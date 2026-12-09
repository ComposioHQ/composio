"""
Setup configuration for Composio Google AI Python Gemini plugin
"""

from pathlib import Path

from setuptools import setup

setup(
    name="composio_google",
    version="0.36.0",
    author="Composio",
    author_email="tech@composio.dev",
    description="Use Composio to get an array of tools with your Google AI Python Gemini model.",
    long_description=(Path(__file__).parent / "README.md").read_text(encoding="utf-8"),
    long_description_content_type="text/markdown",
    url="https://github.com/ComposioHQ/composio",
    classifiers=[
        "Development Status :: 7 - Inactive",
        "Programming Language :: Python :: 3",
        "License :: OSI Approved :: Apache Software License",
        "Operating System :: OS Independent",
    ],
    python_requires=">=3.11,<3.16",
    install_requires=[
        "google-cloud-aiplatform>=1.162.0,<3",
        "composio>=0.36.0,<1",
    ],
    include_package_data=True,
)
