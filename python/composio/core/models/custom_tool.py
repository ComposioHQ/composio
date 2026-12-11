"""Custom tools and toolkits for tool router sessions.

Decorator API for defining custom tools that run in-process alongside
remote Composio tools. Accessed via ``composio.experimental``.

Usage::

    from pydantic import BaseModel, Field
    from composio import Composio

    composio = Composio()

    class GrepInput(BaseModel):
        pattern: str = Field(description="Pattern to search for")

    @composio.experimental.tool()
    def grep(input: GrepInput, ctx):
        \"\"\"Search for a pattern in local files.\"\"\"
        return {"matches": []}

    dev_tools = composio.experimental.Toolkit(
        slug="DEV_TOOLS",
        name="Dev Tools",
        description="Local dev utilities",
    )

    @dev_tools.tool()
    def search_code(input: GrepInput, ctx):
        \"\"\"Search developer resources.\"\"\"
        return {"results": []}

    session = composio.create(
        user_id="default",
        experimental={
            "local_tools": [grep],
            "local_toolkits": [dev_tools],
        },
    )
"""

from __future__ import annotations

import inspect
import sys
import typing as t

from pydantic import BaseModel

from composio.exceptions import ValidationError

from .custom_tool_types import (
    LOCAL_TOOL_PREFIX,
    MAX_SLUG_LENGTH,
    SLUG_REGEX,
    CustomTool,
    CustomToolExecuteFn,
    CustomToolkitWireDefinition,
    CustomToolsMap,
    CustomToolsMapEntry,
    CustomToolWireDefinition,
)
from .tool_router_constants import PRELOAD_TOOLS_ALL

if t.TYPE_CHECKING:
    from composio_client.types.tool_router.session_attach_response import (
        Experimental as SessionAttachResponseExperimental,
    )
    from composio_client.types.tool_router.session_create_response import (
        Experimental as SessionCreateResponseExperimental,
    )
    from composio_client.types.tool_router.session_retrieve_response import (
        Experimental as SessionRetrieveResponseExperimental,
    )


# ────────────────────────────────────────────────────────────────
# Slug validation helpers
# ────────────────────────────────────────────────────────────────


def _validate_slug(slug: str, context: str) -> str:
    """Validate a custom tool or toolkit slug."""
    if not slug:
        raise ValidationError(f"{context}: slug is required")

    if not SLUG_REGEX.match(slug):
        raise ValidationError(
            f"{context}: slug must only contain alphanumeric characters, "
            f"underscores, and hyphens"
        )

    upper = slug.upper()
    if upper.startswith("LOCAL_"):
        raise ValidationError(
            f'{context}: slug must not start with "LOCAL_" — '
            f"this prefix is reserved for internal routing."
        )
    if upper.startswith("COMPOSIO_"):
        raise ValidationError(
            f'{context}: slug must not start with "COMPOSIO_" — '
            f"this prefix is reserved for Composio meta tools."
        )

    return slug


def _compute_final_slug_length(tool_slug: str, toolkit_slug: t.Optional[str]) -> int:
    """Compute the final slug length: LOCAL_[TOOLKIT_]SLUG."""
    length = len(LOCAL_TOOL_PREFIX) + len(tool_slug)
    if toolkit_slug:
        length += len(toolkit_slug) + 1  # +1 for underscore separator
    return length


def _validate_slug_length(
    tool_slug: str, toolkit_slug: t.Optional[str], context: str
) -> None:
    """Validate that the final slug won't exceed the max length."""
    final_length = _compute_final_slug_length(tool_slug, toolkit_slug)
    if final_length > MAX_SLUG_LENGTH:
        prefix = LOCAL_TOOL_PREFIX + (
            f"{toolkit_slug.upper()}_" if toolkit_slug else ""
        )
        available = MAX_SLUG_LENGTH - len(prefix)
        raise ValidationError(
            f'{context}: slug "{tool_slug}" is too long. '
            f'With prefix "{prefix}", the final slug would be {final_length} '
            f"characters (max {MAX_SLUG_LENGTH}). "
            f"Shorten the slug to at most {available} characters."
        )


def _build_final_slug(tool_slug: str, toolkit_slug: t.Optional[str] = None) -> str:
    """Build the final slug: LOCAL_[TOOLKIT_]SLUG."""
    upper = tool_slug.upper()
    if toolkit_slug:
        return f"{LOCAL_TOOL_PREFIX}{toolkit_slug.upper()}_{upper}"
    return f"{LOCAL_TOOL_PREFIX}{upper}"


def _qualified_original_slug_key(toolkit: t.Optional[str], original_slug: str) -> str:
    return f"{toolkit.upper() if toolkit else ''}::{original_slug.upper()}"


def _can_share_original_slug(
    existing: CustomToolsMapEntry, next_entry: CustomToolsMapEntry
) -> bool:
    return (
        existing.toolkit is not None
        and next_entry.toolkit is not None
        and existing.toolkit.lower() != next_entry.toolkit.lower()
    )


def _add_original_slug_alias(
    *,
    by_original_slug: t.Dict[str, CustomToolsMapEntry],
    ambiguous_original_slugs: t.Set[str],
    original_slug: str,
    entry: CustomToolsMapEntry,
) -> None:
    original_slug_key = original_slug.upper()
    if original_slug_key in ambiguous_original_slugs:
        return

    existing = by_original_slug.get(original_slug_key)
    if existing is None:
        by_original_slug[original_slug_key] = entry
        return

    if existing.final_slug.upper() == entry.final_slug.upper():
        return

    if _can_share_original_slug(existing, entry):
        del by_original_slug[original_slug_key]
        ambiguous_original_slugs.add(original_slug_key)
        return

    raise ValidationError(
        f'Custom tool slug collision: original slug "{original_slug}" '
        f'maps to multiple final slugs. "{existing.final_slug}" and '
        f'"{entry.final_slug}" both resolve from "{original_slug_key}".'
    )


def _get_input_json_schema(model: t.Type[BaseModel]) -> t.Dict[str, t.Any]:
    """Convert a Pydantic model class to a JSON Schema dict suitable for the backend."""
    full_schema = model.model_json_schema()
    schema: t.Dict[str, t.Any] = {"type": "object"}
    if "properties" in full_schema:
        schema["properties"] = full_schema["properties"]
    if "required" in full_schema:
        schema["required"] = full_schema["required"]
    if "$defs" in full_schema:
        schema["$defs"] = full_schema["$defs"]
    return schema


# ────────────────────────────────────────────────────────────────
# Internal tool creation (used by decorator API)
# ────────────────────────────────────────────────────────────────


def _create_tool(
    slug: str,
    *,
    name: str,
    description: str,
    input_params: t.Type[BaseModel],
    execute: CustomToolExecuteFn,
    extends_toolkit: t.Optional[str] = None,
    output_params: t.Optional[t.Type[BaseModel]] = None,
    preload: t.Optional[bool] = None,
) -> CustomTool:
    """Internal: create and validate a CustomTool."""
    context = "experimental.tool"

    _validate_slug(slug, context)

    if not name:
        raise ValidationError(f"{context}: name is required")
    if not description:
        raise ValidationError(f"{context}: description is required")

    if not isinstance(input_params, type) or not issubclass(input_params, BaseModel):
        raise ValidationError(
            f"{context}: input_params must be a Pydantic BaseModel subclass. "
            f"Tool input parameters are always an object with named properties."
        )

    try:
        from pydantic import RootModel

        if issubclass(input_params, RootModel):
            raise ValidationError(
                f"{context}: input_params must be a regular BaseModel with named fields, "
                f"not a RootModel. Tool input parameters are always an object with "
                f"named properties."
            )
    except ImportError:
        pass

    if not callable(execute):
        raise ValidationError(f"{context}: execute must be a callable")

    if inspect.iscoroutinefunction(execute):
        raise ValidationError(
            f"{context}: execute must be a synchronous function, not async. "
            f"The Composio Python SDK is synchronous — use a regular "
            f"'def fn(input, ctx)' instead of 'async def'."
        )

    _validate_slug_length(slug, extends_toolkit, context)

    input_schema = _get_input_json_schema(input_params)

    output_schema: t.Optional[t.Dict[str, t.Any]] = None
    if output_params is not None:
        if not isinstance(output_params, type) or not issubclass(
            output_params, BaseModel
        ):
            raise ValidationError(
                f"{context}: output_params must be a Pydantic BaseModel subclass"
            )
        output_schema = output_params.model_json_schema()

    return CustomTool(
        slug=slug,
        name=name,
        description=description,
        extends_toolkit=extends_toolkit,
        input_schema=input_schema,
        output_schema=output_schema,
        input_params=input_params,
        execute=execute,
        preload=preload,
    )


def _get_caller_locals(depth: int = 2) -> t.Optional[t.Mapping[str, t.Any]]:
    """Best-effort lookup of a caller frame's locals."""
    frame = inspect.currentframe()
    try:
        caller = frame
        for _ in range(depth):
            caller = caller.f_back if caller is not None else None
        return caller.f_locals if caller is not None else None
    finally:
        del frame


def _signature(fn: t.Callable[..., t.Any]) -> inspect.Signature:
    """Read a signature without evaluating annotations that may not resolve yet."""
    if sys.version_info >= (3, 14):
        import annotationlib

        # Python 3.14 evaluates annotations lazily; the default VALUE format
        # raises NameError for names defined later or only under TYPE_CHECKING.
        return inspect.signature(fn, annotation_format=annotationlib.Format.FORWARDREF)
    return inspect.signature(fn)


def _resolve_input_annotation(
    fn: t.Callable[..., t.Any],
    param: inspect.Parameter,
    *,
    localns: t.Optional[t.Mapping[str, t.Any]] = None,
) -> t.Any:
    """Resolve the input parameter's annotation, including string annotations.

    Only this one annotation is resolved, so an unresolvable ``ctx`` or return
    annotation (for example one imported under ``TYPE_CHECKING``) does not fail.
    """
    annotation = param.annotation
    if isinstance(annotation, t.ForwardRef):
        annotation = annotation.__forward_arg__
    if not isinstance(annotation, str):
        return annotation

    def holder() -> None: ...

    holder.__annotations__ = {param.name: annotation}
    try:
        return t.get_type_hints(
            holder,
            globalns=getattr(fn, "__globals__", {}),
            localns=dict(localns) if localns is not None else None,
            include_extras=True,
        )[param.name]
    except Exception as exc:
        missing = exc.name if isinstance(exc, NameError) and exc.name else annotation
        raise ValidationError(
            f"experimental.tool: could not resolve the annotation {annotation!r} of "
            f'the first parameter of "{fn.__name__}" '  # ty: ignore[missing-attribute]
            f"({type(exc).__name__}: {exc}). Define {missing} before the tool, and "
            f"import it at runtime rather than under `if TYPE_CHECKING:`."
        ) from exc


def _infer_tool_from_function(
    fn: t.Callable[..., t.Any],
    *,
    slug: t.Optional[str] = None,
    name: t.Optional[str] = None,
    description: t.Optional[str] = None,
    extends_toolkit: t.Optional[str] = None,
    output_params: t.Optional[t.Type[BaseModel]] = None,
    preload: t.Optional[bool] = None,
    annotation_locals: t.Optional[t.Mapping[str, t.Any]] = None,
) -> CustomTool:
    """Create a CustomTool by inferring metadata from a decorated function.

    - slug: from ``fn.__name__.upper()``
    - name: from ``fn.__name__`` humanized
    - description: from ``fn.__doc__``
    - input_params: from the first parameter with a BaseModel type annotation
    """
    # Infer slug
    actual_slug = slug or fn.__name__.upper()  # ty: ignore[missing-attribute]
    actual_name = name or fn.__name__.replace("_", " ").title()  # ty: ignore[missing-attribute]
    actual_description = description or inspect.cleandoc(fn.__doc__ or "")

    if not actual_description:
        raise ValidationError(
            f"experimental.tool: description is required. "
            f'Add a docstring to "{fn.__name__}" or pass description=...'  # ty: ignore[missing-attribute]
        )

    # Validate and infer function signature.
    # Accepted shapes (consistent with TS CustomToolExecuteFn):
    #   (input: BaseModel)          — no session context needed
    #   (input: BaseModel, ctx)     — with session context
    # The first param MUST be annotated with a BaseModel subclass.
    # Reject async before wrapping (wrapper would hide it from _create_tool)
    if inspect.iscoroutinefunction(fn):
        raise ValidationError(
            f'experimental.tool: "{fn.__name__}" is async. '  # ty: ignore[missing-attribute]
            f"The Composio Python SDK is synchronous — use a regular "
            f"'def {fn.__name__}(input, ctx)' instead of 'async def'."  # ty: ignore[missing-attribute]
        )

    params = list(_signature(fn).parameters.values())

    if not params:
        raise ValidationError(
            f'experimental.tool: "{fn.__name__}" must accept at least one parameter '  # ty: ignore[missing-attribute]
            f"annotated with a Pydantic BaseModel subclass, e.g. "
            f"def {fn.__name__}(input: MyInput, ctx): ..."  # ty: ignore[missing-attribute]
        )

    if len(params) > 2:
        raise ValidationError(
            f'experimental.tool: "{fn.__name__}" accepts {len(params)} parameters, '  # ty: ignore[missing-attribute]
            f"but custom tools accept at most 2: (input: BaseModel, ctx). "
            f"Extra parameters will not be populated at runtime."
        )

    # First param must be the input model
    first = params[0]
    first_annotation = _resolve_input_annotation(fn, first, localns=annotation_locals)
    if first_annotation is inspect.Parameter.empty or not (
        isinstance(first_annotation, type) and issubclass(first_annotation, BaseModel)
    ):
        raise ValidationError(
            f'experimental.tool: first parameter of "{fn.__name__}" must be annotated '  # ty: ignore[missing-attribute]
            f"with a Pydantic BaseModel subclass. Got: {first_annotation!r}. "
            f"Expected: def {fn.__name__}(input: MyInput, ctx): ..."  # ty: ignore[missing-attribute]
        )
    input_params: t.Type[BaseModel] = first_annotation

    # Wrap function to match CustomToolExecuteFn: (input, ctx) -> dict,
    # while preserving keyword-only parameters in the user's signature.
    if first.kind is inspect.Parameter.KEYWORD_ONLY:

        def execute(input: t.Any, ctx: t.Any) -> t.Dict[str, t.Any]:
            kwargs = {first.name: input}
            if len(params) == 2:
                kwargs[params[1].name] = ctx
            return fn(**kwargs)
    elif len(params) == 2 and params[1].kind is inspect.Parameter.KEYWORD_ONLY:

        def execute(input: t.Any, ctx: t.Any) -> t.Dict[str, t.Any]:
            return fn(input, **{params[1].name: ctx})
    elif len(params) == 1:

        def execute(input: t.Any, ctx: t.Any) -> t.Dict[str, t.Any]:
            return fn(input)
    else:
        execute = fn

    return _create_tool(
        slug=actual_slug,
        name=actual_name,
        description=actual_description,
        input_params=input_params,
        execute=execute,
        extends_toolkit=extends_toolkit,
        output_params=output_params,
        preload=preload,
    )


# ────────────────────────────────────────────────────────────────
# ExperimentalToolkit — custom toolkit with .tool() decorator
# ────────────────────────────────────────────────────────────────


class ExperimentalToolkit:
    """Custom toolkit that groups related tools under one namespace.

    Use ``@toolkit.tool()`` to add tools. Pass the toolkit to
    ``composio.create(experimental={"local_toolkits": [toolkit]})``.

    Tools added to a toolkit must NOT use ``extends_toolkit`` — they
    inherit the toolkit identity instead.

    Example::

        dev_tools = composio.experimental.Toolkit(
            slug="DEV_TOOLS",
            name="Dev Tools",
            description="Local dev utilities",
        )

        @dev_tools.tool()
        def search_code(input: SearchInput, ctx):
            \"\"\"Search developer resources.\"\"\"
            return {"results": []}
    """

    def __init__(
        self,
        *,
        slug: str,
        name: str,
        description: str,
        preload: t.Optional[bool] = None,
    ) -> None:
        context = "experimental.Toolkit"
        _validate_slug(slug, context)
        if not name:
            raise ValidationError(f"{context}: name is required")
        if not description:
            raise ValidationError(f"{context}: description is required")

        self.slug = slug
        self.name = name
        self.description = description
        self.preload = preload
        self._tools: t.List[CustomTool] = []

    @property
    def tools(self) -> t.Tuple[CustomTool, ...]:
        return tuple(self._tools)

    @t.overload
    def tool(self, fn: t.Callable[..., t.Any], /) -> CustomTool: ...

    @t.overload
    def tool(
        self,
        *,
        slug: t.Optional[str] = None,
        name: t.Optional[str] = None,
        description: t.Optional[str] = None,
        output_params: t.Optional[t.Type[BaseModel]] = None,
        preload: t.Optional[bool] = None,
    ) -> t.Callable[[t.Callable[..., t.Any]], CustomTool]: ...

    def tool(
        self,
        fn: t.Optional[t.Callable[..., t.Any]] = None,
        *,
        slug: t.Optional[str] = None,
        name: t.Optional[str] = None,
        description: t.Optional[str] = None,
        output_params: t.Optional[t.Type[BaseModel]] = None,
        preload: t.Optional[bool] = None,
    ) -> t.Union[CustomTool, t.Callable[[t.Callable[..., t.Any]], CustomTool]]:
        """Decorator to add a tool to this toolkit.

        Infers slug, name, description, and input_params from the function
        if not explicitly provided.
        """

        def decorator(f: t.Callable[..., t.Any]) -> CustomTool:
            annotation_locals = _get_caller_locals()
            custom_tool = _infer_tool_from_function(
                f,
                slug=slug,
                name=name,
                description=description,
                output_params=output_params,
                preload=preload,
                annotation_locals=annotation_locals,
                # No extends_toolkit for toolkit tools
            )
            _validate_slug_length(
                custom_tool.slug, self.slug, f'experimental.Toolkit("{self.slug}").tool'
            )
            self._tools.append(custom_tool)
            return custom_tool

        if fn is not None:
            custom_tool = _infer_tool_from_function(
                fn,
                slug=slug,
                name=name,
                description=description,
                output_params=output_params,
                preload=preload,
                annotation_locals=_get_caller_locals(),
            )
            _validate_slug_length(
                custom_tool.slug,
                self.slug,
                f'experimental.Toolkit("{self.slug}").tool',
            )
            self._tools.append(custom_tool)
            return custom_tool
        return decorator


LocalToolkit = ExperimentalToolkit
"""Toolkit that groups local tools, created with ``composio.experimental.Toolkit()``."""


# ────────────────────────────────────────────────────────────────
# Serialization (for backend API payload)
# ────────────────────────────────────────────────────────────────


def _serialized_preload_value(
    preload: t.Optional[bool],
    inherited_preload: t.Optional[bool],
    default_preload: bool,
) -> t.Optional[bool]:
    inherited_or_default = (
        inherited_preload if inherited_preload is not None else default_preload
    )
    if preload is not None:
        return preload if preload or inherited_or_default else None
    if inherited_preload is not None:
        return inherited_preload if inherited_preload or default_preload else None
    return True if default_preload else None


def serialize_custom_tools(
    tools: t.List[CustomTool],
    *,
    default_preload: bool = False,
) -> t.List[CustomToolWireDefinition]:
    """Serialize custom tools into the format expected by the backend."""
    result: t.List[CustomToolWireDefinition] = []
    for tool in tools:
        entry: CustomToolWireDefinition = {
            "slug": tool.slug,
            "name": tool.name,
            "description": tool.description,
            "input_schema": tool.input_schema,
        }
        if tool.output_schema:
            entry["output_schema"] = tool.output_schema
        if tool.extends_toolkit:
            entry["extends_toolkit"] = tool.extends_toolkit
        preload = _serialized_preload_value(
            tool.preload, inherited_preload=None, default_preload=default_preload
        )
        if preload is not None:
            entry["preload"] = preload
        result.append(entry)
    return result


def serialize_custom_toolkits(
    toolkits: t.Sequence[ExperimentalToolkit],
    *,
    default_preload: bool = False,
) -> t.List[CustomToolkitWireDefinition]:
    """Serialize custom toolkits into the format expected by the backend."""
    result: t.List[CustomToolkitWireDefinition] = []
    for tk in toolkits:
        toolkit_tools: t.List[CustomToolWireDefinition] = []
        for tool in tk.tools:
            entry: CustomToolWireDefinition = {
                "slug": tool.slug,
                "name": tool.name,
                "description": tool.description,
                "input_schema": tool.input_schema,
            }
            if tool.output_schema:
                entry["output_schema"] = tool.output_schema
            preload = _serialized_preload_value(
                tool.preload,
                inherited_preload=tk.preload,
                default_preload=default_preload,
            )
            if preload is not None:
                entry["preload"] = preload
            toolkit_tools.append(entry)
        toolkit_entry: CustomToolkitWireDefinition = {
            "slug": tk.slug,
            "name": tk.name,
            "description": tk.description,
            "tools": toolkit_tools,
        }
        preload = _serialized_preload_value(
            tk.preload, inherited_preload=None, default_preload=default_preload
        )
        if preload is not None:
            toolkit_entry["preload"] = preload
        result.append(toolkit_entry)
    return result


# ────────────────────────────────────────────────────────────────
# Routing map builders
# ────────────────────────────────────────────────────────────────


def build_custom_tools_map(
    tools: t.List[CustomTool],
    toolkits: t.Optional[t.List[ExperimentalToolkit]] = None,
) -> CustomToolsMap:
    """Build a CustomToolsMap from custom tools and toolkits."""
    by_final_slug: t.Dict[str, CustomToolsMapEntry] = {}
    by_original_slug: t.Dict[str, CustomToolsMapEntry] = {}
    by_toolkit_and_original_slug: t.Dict[str, CustomToolsMapEntry] = {}
    ambiguous_original_slugs: t.Set[str] = set()

    def add_entry(
        handle: CustomTool, final_slug: str, toolkit: t.Optional[str]
    ) -> None:
        original_slug = handle.slug.upper()
        # Custom tool slugs are matched case-insensitively across local and response maps.
        final_slug_key = final_slug.upper()

        if len(final_slug) > MAX_SLUG_LENGTH:
            raise ValidationError(
                f'Custom tool slug "{handle.slug}" produces final slug '
                f'"{final_slug}" which exceeds {MAX_SLUG_LENGTH} characters.'
            )

        if final_slug_key in by_final_slug:
            raise ValidationError(
                f'Custom tool slug collision: "{final_slug}" is already registered.'
            )

        qualified_key = _qualified_original_slug_key(toolkit, original_slug)
        if qualified_key in by_toolkit_and_original_slug:
            raise ValidationError(
                f'Custom tool slug collision: original slug "{handle.slug}" '
                f'is already registered for toolkit "{toolkit or "custom"}".'
            )

        entry = CustomToolsMapEntry(
            handle=handle, final_slug=final_slug, toolkit=toolkit
        )
        by_final_slug[final_slug_key] = entry
        by_toolkit_and_original_slug[qualified_key] = entry
        _add_original_slug_alias(
            by_original_slug=by_original_slug,
            ambiguous_original_slugs=ambiguous_original_slugs,
            original_slug=original_slug,
            entry=entry,
        )

    # Process standalone tools
    for handle in tools:
        add_entry(
            handle,
            _build_final_slug(handle.slug, handle.extends_toolkit),
            handle.extends_toolkit,
        )

    # Process toolkit tools
    if toolkits:
        for tk in toolkits:
            for handle in tk.tools:
                add_entry(handle, _build_final_slug(handle.slug, tk.slug), tk.slug)

    return CustomToolsMap(
        by_final_slug=by_final_slug,
        by_original_slug=by_original_slug,
        by_toolkit_and_original_slug=by_toolkit_and_original_slug,
        ambiguous_original_slugs=ambiguous_original_slugs,
        toolkits=list(toolkits) if toolkits else None,
        tools=list(tools) if tools else None,
    )


def build_custom_tools_map_from_response(
    tools: t.List[CustomTool],
    toolkits: t.Optional[t.List[ExperimentalToolkit]],
    experimental: t.Optional[
        t.Union[
            "SessionAttachResponseExperimental",
            "SessionCreateResponseExperimental",
            "SessionRetrieveResponseExperimental",
        ]
    ],
) -> CustomToolsMap:
    """Build a CustomToolsMap using the slug/original_slug mapping from the backend response."""
    by_final_slug: t.Dict[str, CustomToolsMapEntry] = {}
    by_original_slug: t.Dict[str, CustomToolsMapEntry] = {}
    by_toolkit_and_original_slug: t.Dict[str, CustomToolsMapEntry] = {}
    ambiguous_original_slugs: t.Set[str] = set()

    # Build lookups from toolkit + original slug and from original slug -> matches.
    handles_by_qualified_original: t.Dict[
        str, t.Tuple[CustomTool, t.Optional[str]]
    ] = {}
    handles_by_original: t.Dict[str, t.List[t.Tuple[CustomTool, t.Optional[str]]]] = {}

    def register_handle(handle: CustomTool, toolkit: t.Optional[str]) -> None:
        original_slug = handle.slug.upper()
        match = (handle, toolkit)
        handles_by_qualified_original[
            _qualified_original_slug_key(toolkit, original_slug)
        ] = match
        handles_by_original.setdefault(original_slug, []).append(match)

    for handle in tools:
        register_handle(handle, handle.extends_toolkit)
    if toolkits:
        for tk in toolkits:
            for handle in tk.tools:
                register_handle(handle, tk.slug)

    def find_handle(
        final_slug: str, original_slug: str, toolkit: t.Optional[str]
    ) -> t.Optional[t.Tuple[CustomTool, t.Optional[str]]]:
        original_slug_key = original_slug.upper()
        qualified_match = handles_by_qualified_original.get(
            _qualified_original_slug_key(toolkit, original_slug_key)
        )
        if qualified_match is not None:
            return qualified_match

        bare_matches = handles_by_original.get(original_slug_key, [])
        if not bare_matches:
            # Response tool not defined locally; nothing to route in-process.
            return None
        # A bare match may only stand in when the response carries no toolkit
        # identity. Binding a toolkit child to another toolkit's handler would
        # silently execute the wrong implementation.
        if toolkit is None and len(bare_matches) == 1:
            return bare_matches[0]

        registered = sorted(
            {(match_toolkit or "custom").upper() for _, match_toolkit in bare_matches}
        )
        raise ValidationError(
            f'Cannot map custom tool "{final_slug}": original slug '
            f'"{original_slug}" for toolkit "{toolkit or "custom"}" has no exact '
            f"local match. Registered for toolkits: {', '.join(registered)}."
        )

    def add_entry(
        final_slug: str, original_slug: str, toolkit: t.Optional[str]
    ) -> None:
        resolved_toolkit = toolkit
        match = find_handle(final_slug, original_slug, resolved_toolkit)
        if not match:
            return
        handle, default_toolkit = match
        if resolved_toolkit is None:
            resolved_toolkit = default_toolkit

        final_slug_key = final_slug.upper()
        if final_slug_key in by_final_slug:
            raise ValidationError(
                f'Custom tool slug collision: "{final_slug}" is already registered.'
            )

        qualified_key = _qualified_original_slug_key(resolved_toolkit, original_slug)
        if qualified_key in by_toolkit_and_original_slug:
            raise ValidationError(
                f'Custom tool slug collision: original slug "{handle.slug}" '
                f'is already registered for toolkit "{resolved_toolkit or "custom"}".'
            )

        entry = CustomToolsMapEntry(
            handle=handle, final_slug=final_slug, toolkit=resolved_toolkit
        )
        by_final_slug[final_slug_key] = entry
        by_toolkit_and_original_slug[qualified_key] = entry
        _add_original_slug_alias(
            by_original_slug=by_original_slug,
            ambiguous_original_slugs=ambiguous_original_slugs,
            original_slug=original_slug,
            entry=entry,
        )

    if experimental and experimental.custom_tools:
        for ct in experimental.custom_tools:
            add_entry(ct.slug, ct.original_slug, ct.extends_toolkit)

    if experimental and experimental.custom_toolkits:
        for ctk in experimental.custom_toolkits:
            for ctk_tool in ctk.tools:
                add_entry(ctk_tool.slug, ctk_tool.original_slug, ctk.slug)

    # Ambiguity follows the local definitions, not whichever subset the
    # response happened to include: a shared child slug must never become
    # callable by its bare name just because a sibling was omitted.
    for original_slug_key, matches in handles_by_original.items():
        if len(matches) > 1:
            by_original_slug.pop(original_slug_key, None)
            ambiguous_original_slugs.add(original_slug_key)

    return CustomToolsMap(
        by_final_slug=by_final_slug,
        by_original_slug=by_original_slug,
        by_toolkit_and_original_slug=by_toolkit_and_original_slug,
        ambiguous_original_slugs=ambiguous_original_slugs,
        toolkits=list(toolkits) if toolkits else None,
        tools=list(tools) if tools else None,
    )


def find_custom_tool_map_entry_by_final_slug(
    custom_tools_map: t.Optional[CustomToolsMap],
    slug: str,
) -> t.Optional[CustomToolsMapEntry]:
    """Find a custom tool entry by final slug only."""
    if custom_tools_map is None:
        return None
    return custom_tools_map.by_final_slug.get(slug.upper())


def find_custom_tool_map_entry_by_toolkit_and_original_slug(
    custom_tools_map: t.Optional[CustomToolsMap],
    toolkit: t.Optional[str],
    slug: str,
) -> t.Optional[CustomToolsMapEntry]:
    """Find a custom toolkit tool by toolkit slug and original tool slug."""
    if custom_tools_map is None:
        return None
    return custom_tools_map.by_toolkit_and_original_slug.get(
        _qualified_original_slug_key(toolkit, slug)
    )


def assert_no_custom_tool_slugs_in_preload(
    preload_tools: t.Union[t.Sequence[str], t.Literal["all"], None],
    custom_tools_map: t.Optional[CustomToolsMap],
) -> None:
    """Reject legacy top-level preload of custom tool slugs."""
    if preload_tools is None or preload_tools == PRELOAD_TOOLS_ALL:
        return
    if isinstance(preload_tools, str):
        raise ValidationError(
            'preload.tools must be a list of Composio tool slugs or "all". '
            "Set preload=True on the SDK custom tool or custom toolkit "
            "definition to expose custom tools directly."
        )

    custom_preload_slugs = []
    for slug in preload_tools:
        normalized = slug.upper()
        if normalized.startswith(LOCAL_TOOL_PREFIX) or (
            # Top-level preload.tools is only for Composio-managed tool slugs.
            # Custom tools use preload=True on their SDK definitions instead.
            custom_tools_map is not None
            and (
                normalized in custom_tools_map.by_original_slug
                or normalized in custom_tools_map.ambiguous_original_slugs
                or normalized in custom_tools_map.by_final_slug
            )
        ):
            custom_preload_slugs.append(slug)

    if custom_preload_slugs:
        raise ValidationError(
            "Custom tool slugs are not supported in preload.tools: "
            f"{', '.join(custom_preload_slugs)}. Set preload=True on the SDK "
            "custom tool or custom toolkit definition instead."
        )


def get_preloaded_custom_tool_slugs(
    custom_tools_map: t.Optional[CustomToolsMap],
    *,
    default_preload: bool = False,
) -> t.List[str]:
    """Return final custom tool slugs selected locally for preload."""
    if custom_tools_map is None:
        return []

    seen: t.Set[str] = set()
    custom_tool_slugs: t.List[str] = []

    for entry in custom_tools_map.by_final_slug.values():
        toolkit = next(
            (
                tk
                for tk in custom_tools_map.toolkits or []
                if entry.toolkit and tk.slug.lower() == entry.toolkit.lower()
            ),
            None,
        )
        should_preload = (
            entry.handle.preload
            if entry.handle.preload is not None
            else toolkit.preload
            if toolkit is not None and toolkit.preload is not None
            else default_preload
        )
        if not should_preload:
            continue

        final_slug_key = entry.final_slug.upper()
        if final_slug_key in seen:
            continue

        seen.add(final_slug_key)
        custom_tool_slugs.append(entry.final_slug)

    return custom_tool_slugs
