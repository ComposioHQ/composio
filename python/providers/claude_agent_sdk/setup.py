"""
Setup configuration for Composio Claude Agent SDK plugin
"""

from pathlib import Path

from setuptools import find_packages, setup

setup(
    name="composio_claude_agent_sdk",
    version="0.36.0",
    author="Composio",
    author_email="tech@composio.dev",
    description="Use Composio to get array of tools for Claude Agent SDK",
    long_description=(Path(__file__).parent / "README.md").read_text(encoding="utf-8"),
    long_description_content_type="text/markdown",
    url="https://github.com/ComposioHQ/composio",
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: Apache Software License",
        "Operating System :: OS Independent",
    ],
    python_requires=">=3.11,<3.16",
    packages=find_packages(exclude=["tests", "tests.*"]),
    install_requires=[
        "claude-agent-sdk>=0.2.128,<1",
        "mcp>=1.23,<2",
        "composio>=0.36.0,<1",
    ],
    include_package_data=True,
)
