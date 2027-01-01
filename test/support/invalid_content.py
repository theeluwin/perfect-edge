"""Run the real compiler against a batch of invalid YAML variants in one fixture."""
import json
import sys
from contextlib import redirect_stdout
from copy import deepcopy
from functools import cache
from pathlib import Path
from unittest.mock import patch

import yaml

root, target = sys.argv[1:]
sys.path.insert(0, str(Path(root) / "scripts"))
import content_io

cached = cache(content_io.read)


def read(stem):
    # The compiler annotates some inputs in place. Every case gets fresh
    # objects, but the unmodified tracks and translations are parsed once.
    if stem == target:
        return yaml.load(variant, Loader=content_io.Loader)
    return deepcopy(cached(stem))


errors = []
with patch.object(content_io, "read", read), redirect_stdout(sys.stderr):
    from content import compile_content

    for variant in json.load(sys.stdin):
        try:
            compile_content()
        except (ValueError, KeyError, TypeError, AttributeError, IndexError, yaml.YAMLError) as error:
            errors.append(str(error))
        else:
            errors.append(None)
json.dump(errors, sys.stdout)
