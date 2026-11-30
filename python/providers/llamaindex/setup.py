"""
Setup configuration for Composio LangGraph plugin
"""

from pathlib import Path

from setuptools import setup

setup(
    name="composio_llamaindex",
    version="0.35.0",
    author="composio",
    author_email="tech@composio.dev",
    description="Use Composio to get array of tools with LlamaIndex Agent Workflows",
    long_description=(Path(__file__).parent / "README.md").read_text(encoding="utf-8"),
    long_description_content_type="text/markdown",
    url="https://github.com/ComposioHQ/composio",
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: Apache Software License",
        "Operating System :: OS Independent",
    ],
    python_requires=">=3.11,<3.16",
    install_requires=["llama-index>=0.14.23,<1", "composio>=0.35.0,<1"],
    include_package_data=True,
)
