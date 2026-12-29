# Tests

- Test the API's endpoints and who may use them with Tavern, in `tests/api`. Run them with
  `make test-api`. When `api.yaml` changes, update these tests.
- Do not write Python tests for the generated endpoints in `services/api`.
- Test generated behaviour (access, paging, filters, validation) once, in `packages/fastendpoints`,
  using its own `tests/sample.yaml`.
- In `services/api`, only test handwritten code, such as `/me`, and that the migrations match the models.
- If an endpoint needs behaviour that `api.yaml` cannot express, prefer a new `fastendpoints` option
  over a workaround in the service.
