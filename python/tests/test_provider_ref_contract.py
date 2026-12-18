"""Completeness inventory; native behavior runs in provider contract suites."""

from pathlib import Path

from tests.test_provider_schema_contract import PROVIDERS


def test_every_distributed_provider_has_a_schema_contract():
    directory = Path(__file__).resolve().parents[1] / "providers"
    discovered = {
        child.name
        for child in directory.iterdir()
        if child.is_dir() and (child / "pyproject.toml").is_file()
    }
    # TypeSafe emits questions and has a separate canonical question contract.
    declared = (set(PROVIDERS) - {"openai_responses"}) | {"typesafe"}
    assert discovered == declared
    assert (Path(__file__).parent / "test_typesafe_provider.py").is_file()
