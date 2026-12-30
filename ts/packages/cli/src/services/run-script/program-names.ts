/**
 * Names the source rewrites (`src/commands/run-source-transforms.ts`) put in a script and the engine
 * defines around it. The first two are as long as the text they replace, so columns stay put.
 */

/** Stands for `import.meta`. */
export const IMPORT_META_NAME = '$importMeta';

/** Stands for `import` in `import(specifier)`. */
export const LOAD_MODULE_NAME = '$load_';

/** The modules of the local files a script imports, in order, where its imports are initialized. */
export const LINKED_MODULES_NAME = '__composioLinked';
