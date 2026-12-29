"""Print the OpenAPI description of the API: `python -m api.openapi`."""

import json

from api.main import app

if __name__ == "__main__":
    print(json.dumps(app.openapi()))
