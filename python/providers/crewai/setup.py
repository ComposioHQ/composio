"""Setup configuration for the composio crewai toolset"""

from pathlib import Path

from setuptools import setup

setup(
    name="composio_crewai",
    version="0.35.1",
    author="Composio",
    author_email="tech@composio.dev",
    description="Use Composio to get an array of tools with your CrewAI agent.",
    long_description=(Path(__file__).parent / "README.md").read_text(encoding="utf-8"),
    long_description_content_type="text/markdown",
    url="https://github.com/ComposioHQ/composio",
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: Apache Software License",
        "Operating System :: OS Independent",
    ],
    python_requires=">=3.11,<3.16",
    install_requires=["crewai>=1.15.42,<2.0.0", "composio>=0.35.0,<1"],
    include_package_data=True,
)
