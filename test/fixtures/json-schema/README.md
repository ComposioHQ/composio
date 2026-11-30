# JSON Schema ground truth

Python and TypeScript tests read these same files. The loaders live with each test runner; the expected data has one canonical location.

`object-cases.json` records conversion acceptance and materialized argument values. `strict-cases.json` records the intended strict-provider transformation, including unsupported constructs and null-omission behavior. These contracts differ: a strict-provider projection may deliberately change the model-facing shape while preserving execution semantics through argument normalization.

Expected answers are reviewed data. Do not regenerate them by calling the implementation under test. Each new semantic regression needs a positive instance, a counterexample, its dialect or explicit SDK policy, and the processing paths it protects. When a provider cannot represent the contract, test its explicit unsupported result or documented compatibility projection.

Schemas declaring named properties intentionally default to closed objects in Composio tool inputs. General JSON Schema defaults to open objects. Oracle comparisons must state which contract they exercise rather than silently treating this difference as a converter bug.

Run the package tests through the commands in each package manifest. Shared corpus changes must trigger both language suites and invalidate affected test caches.
