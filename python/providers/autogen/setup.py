"""
Setup configuration for Composio Gemin plugin
"""

from pathlib import Path

from setuptools import setup

setup(
    name="composio_autogen",
    version="0.35.0",
    author="Composio",
    author_email="tech@composio.dev",
    description="Use Composio to get an array of tools with your Autogen agent.",
    long_description=(Path(__file__).parent / "README.md").read_text(encoding="utf-8"),
    long_description_content_type="text/markdown",
    url="https://github.com/ComposioHQ/composio",
    classifiers=[
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: Apache Software License",
        "Operating System :: OS Independent",
    ],
    python_requires=">=3.11,<3.16",
    install_requires=[
        # ag2 1.x removed the top-level `autogen` namespace this provider imports.
        "ag2>=0.14,<1.0",
        "flaml==2.8.0",
        "autogen_core>=0.7.5,<1",
        "composio>=0.35.0,<1",
    ],
    include_package_data=True,
)
