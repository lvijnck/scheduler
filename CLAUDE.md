# Tests

- Test the running API with Tavern, in `services/tavern`. Run it with `make test-api`.
- Test what users do, as a story, and not every endpoint for every role: that would only repeat
  `api.yaml`.
- Do not write Python tests for the generated endpoints in `services/api`.
- Test generated behaviour (access, paging, filters, validation) once, in `packages/fastendpoints`,
  using its own `tests/sample.yaml`.
- In `services/api`, only test handwritten code, such as `/me`, and that the migrations match the models.
- If an endpoint needs behaviour that `api.yaml` cannot express, prefer a new `fastendpoints` option
  over a workaround in the service.
