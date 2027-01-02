"""Typed loader for the canonical cross-SDK JSON Schema ground truth."""

import json
import typing as t
from pathlib import Path

from pydantic import BaseModel, ConfigDict, Field

CORPUS_DIRECTORY = (
    Path(__file__).resolve().parents[3] / "test" / "fixtures" / "json-schema"
)
CORPUS_PATH = CORPUS_DIRECTORY / "object-cases.json"
STRICT_CORPUS_PATH = CORPUS_DIRECTORY / "strict-cases.json"
REFERENCE_CORPUS_PATH = CORPUS_DIRECTORY / "reference-cases.json"
SEMANTIC_CORPUS_PATH = CORPUS_DIRECTORY / "semantic-cases.json"
REJECTION_CORPUS_PATH = CORPUS_DIRECTORY / "rejection-cases.json"

Language = t.Literal["zod", "effect", "python"]
LANGUAGES: t.Tuple[Language, ...] = ("zod", "effect", "python")
# The Ajv oracle records its own answer where its format profile differs; like
# a language override, it needs a divergence reason.
OVERRIDES: t.Tuple[str, ...] = (*LANGUAGES, "ajv")

_UNSET = object()


class LanguageExpectation(BaseModel):
    """Per-language expectation. `output` is absent when the case does not pin one."""

    model_config = ConfigDict(extra="forbid")

    output: t.Any = _UNSET
    accepted: t.Optional[bool] = None

    @property
    def has_output(self) -> bool:
        return self.output is not _UNSET


class Divergence(BaseModel):
    model_config = ConfigDict(extra="forbid")

    reason: str = Field(min_length=1)


class CorpusInstance(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input: t.Dict[str, t.Any]
    accepted: bool
    zod: t.Optional[LanguageExpectation] = None
    effect: t.Optional[LanguageExpectation] = None
    python: t.Optional[LanguageExpectation] = None
    ajv: t.Optional[LanguageExpectation] = None
    divergence: t.Optional[Divergence] = None

    def accepted_for(self, language: Language) -> bool:
        """Acceptance for one language: the shared flag unless a declared divergence overrides it."""
        expectation: t.Optional[LanguageExpectation] = getattr(self, language)
        if expectation is not None and expectation.accepted is not None:
            return expectation.accepted
        return self.accepted


class Ingress(BaseModel):
    model_config = ConfigDict(extra="forbid")

    accepted: bool
    preserved: t.Dict[str, t.Any]


class CorpusCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    description: t.Optional[str] = None
    divergesFromJsonSchema: t.Optional[str] = None  # noqa: N815
    schema_: t.Dict[str, t.Any] = Field(alias="schema")
    ingress: t.Optional[Ingress] = None
    instances: t.List[CorpusInstance] = Field(min_length=1)


class Corpus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cases: t.List[CorpusCase] = Field(min_length=1)


def assert_corpus_invariants(cases: t.Sequence[CorpusCase]) -> None:
    """Ids are unique, and a language may only disagree about acceptance when it says why."""
    seen: t.Set[str] = set()
    for case in cases:
        if case.id in seen:
            raise ValueError(f"Duplicate corpus case id: {case.id}")
        seen.add(case.id)

        for index, instance in enumerate(case.instances):
            for language in OVERRIDES:
                expectation: t.Optional[LanguageExpectation] = getattr(
                    instance, language
                )
                override = expectation.accepted if expectation else None
                if (
                    override is not None
                    and override != instance.accepted
                    and instance.divergence is None
                ):
                    raise ValueError(
                        f"Corpus case {case.id} instance {index} overrides {language} "
                        "acceptance without a divergence reason"
                    )


_cached: t.Optional[t.List[CorpusCase]] = None


def load_object_cases() -> t.List[CorpusCase]:
    """Decode the shared corpus and enforce its cross-language invariants."""
    global _cached
    if _cached is None:
        cases = Corpus.model_validate(
            json.loads(CORPUS_PATH.read_text(encoding="utf-8"))
        ).cases
        assert_corpus_invariants(cases)
        _cached = cases
    return _cached


def find_case(case_id: str) -> CorpusCase:
    """Look up one case by id, failing loudly when the corpus no longer carries it."""
    for case in load_object_cases():
        if case.id == case_id:
            return case
    raise LookupError(f"Corpus is missing the {case_id} case")


class StrictIncompatibility(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str
    keyword: str = Field(min_length=1)


class StrictChange(BaseModel):
    model_config = ConfigDict(extra="forbid")

    path: str
    reason: str = Field(min_length=1)


class StrictArguments(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input: t.Dict[str, t.Any]
    output: t.Dict[str, t.Any]
    execute_accepted: bool = Field(alias="executeAccepted")


class StrictExpectation(BaseModel):
    """Either the exact strict schema, or the constructs reported as unsupported."""

    model_config = ConfigDict(extra="forbid")

    schema_: t.Optional[t.Dict[str, t.Any]] = Field(default=None, alias="schema")
    unsupported: t.Optional[t.List[StrictIncompatibility]] = Field(
        default=None, min_length=1
    )


class StrictCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    description: t.Optional[str] = None
    schema_: t.Dict[str, t.Any] = Field(alias="schema")
    strict: StrictExpectation
    changes: t.Optional[t.List[StrictChange]] = None
    arguments: t.Optional[t.List[StrictArguments]] = None
    construction_error: t.Optional[
        t.Literal[
            "nonproductive-reference-cycle",
            "unresolved-reference",
            "invalid-schema-map",
            "invalid-keyword",
        ]
    ] = Field(default=None, alias="constructionError")


class StrictCorpus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cases: t.List[StrictCase] = Field(min_length=1)


_cached_strict: t.Optional[t.List[StrictCase]] = None


def load_strict_cases() -> t.List[StrictCase]:
    """Decode the canonical strict-mode corpus."""
    global _cached_strict
    if _cached_strict is None:
        cases = StrictCorpus.model_validate(
            json.loads(STRICT_CORPUS_PATH.read_text(encoding="utf-8"))
        ).cases
        seen: t.Set[str] = set()
        for case in cases:
            if case.id in seen:
                raise ValueError(f"Duplicate strict case id: {case.id}")
            seen.add(case.id)
            if (case.strict.schema_ is None) == (case.strict.unsupported is None):
                raise ValueError(f"Strict case {case.id} must pin exactly one outcome")
        _cached_strict = cases
    return _cached_strict


class ReferenceCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    schema_: t.Union[bool, t.Dict[str, t.Any]] = Field(alias="schema")
    strategy: t.Literal["throw", "sentinel"] = "throw"
    expected: t.Union[bool, t.Dict[str, t.Any], None] = None
    error: t.Optional[t.Literal["reference-resolution"]] = None


class ReferenceCorpus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cases: t.List[ReferenceCase] = Field(min_length=1)


def load_reference_cases() -> t.List[ReferenceCase]:
    return ReferenceCorpus.model_validate_json(
        REFERENCE_CORPUS_PATH.read_text(encoding="utf-8")
    ).cases


class SemanticInstance(CorpusInstance):
    input: t.Any
    accepted: bool
    output: t.Any = None
    provider_inputs: t.Dict[str, t.Dict[str, t.Any]] = Field(
        default_factory=dict, alias="providerInputs"
    )
    provider_outputs: t.Dict[str, t.Dict[str, t.Any]] = Field(
        default_factory=dict, alias="providerOutputs"
    )


class SemanticCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str = Field(min_length=1)
    description: t.Optional[str] = None
    divergesFromJsonSchema: t.Optional[str] = None  # noqa: N815
    ingress: t.Optional[Ingress] = None
    schema_: t.Union[bool, t.Dict[str, t.Any]] = Field(alias="schema")
    instances: t.List[SemanticInstance] = Field(min_length=1)
    unsupported_providers: t.List[str] = Field(
        default_factory=list, alias="unsupportedProviders"
    )


class SemanticCorpus(BaseModel):
    model_config = ConfigDict(extra="forbid")

    cases: t.List[SemanticCase] = Field(min_length=1)


class OfficialCorpus(SemanticCorpus):
    version: t.Literal[1]
    upstream: t.Dict[str, t.Any]
    policy: str


def load_projection_cases() -> t.List[SemanticCase]:
    return (
        SemanticCorpus.model_validate_json(
            SEMANTIC_CORPUS_PATH.read_text(encoding="utf-8")
        ).cases
        + OfficialCorpus.model_validate_json(
            (CORPUS_DIRECTORY / "official-cases.json").read_text(encoding="utf-8")
        ).cases
    )


def load_provider_cases() -> t.List[SemanticCase]:
    objects = [
        SemanticCase.model_validate(case.model_dump(by_alias=True, exclude_none=True))
        for case in load_object_cases()
    ]
    return objects + [
        case
        for case in load_projection_cases()
        if isinstance(case.schema_, dict) and case.schema_.get("type") == "object"
    ]


class RejectionCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    schema_: t.Union[bool, t.Dict[str, t.Any]] = Field(alias="schema")
    error: t.Literal[
        "unsupported-dialect",
        "unsupported-vocabulary",
        "unsupported-pattern",
        "nonproductive-reference-cycle",
        "unresolved-reference",
        "ambiguous-reference",
        "invalid-composition",
        "invalid-keyword",
        "invalid-schema-map",
    ]
    keyword: str


class RejectionCorpus(BaseModel):
    cases: t.List[RejectionCase]


def load_rejection_cases() -> t.List[RejectionCase]:
    return RejectionCorpus.model_validate_json(
        REJECTION_CORPUS_PATH.read_text(encoding="utf-8")
    ).cases


class DefaultModeInstance(BaseModel):
    model_config = ConfigDict(extra="forbid")

    input: t.Dict[str, t.Any]
    accepted: bool
    outputs: t.Dict[t.Literal["preserve", "suppress"], t.Dict[str, t.Any]] = Field(
        default_factory=dict
    )


class DefaultModeCase(BaseModel):
    model_config = ConfigDict(extra="forbid")

    id: str
    schema_: t.Dict[str, t.Any] = Field(alias="schema")
    default_paths: t.List[str] = Field(alias="defaultPaths")
    provider_default_paths: t.Dict[str, t.List[str]] = Field(
        default_factory=dict, alias="providerDefaultPaths"
    )
    unsupported_providers: t.List[str] = Field(
        default_factory=list, alias="unsupportedProviders"
    )
    construction_errors: t.Dict[t.Literal["preserve", "suppress"], str] = Field(
        default_factory=dict, alias="constructionErrors"
    )
    instances: t.List[DefaultModeInstance] = Field(min_length=1)


class DefaultModeCorpus(BaseModel):
    cases: t.List[DefaultModeCase] = Field(min_length=1)


def load_default_mode_cases() -> t.List[DefaultModeCase]:
    return DefaultModeCorpus.model_validate_json(
        (CORPUS_DIRECTORY / "mode-cases.json").read_text(encoding="utf-8")
    ).cases
