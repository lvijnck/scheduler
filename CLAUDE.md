# Tests

- Do not write tests for the generated endpoints in `services/api`. An API testing framework will be
  added later.
- Test generated behaviour (access, paging, filters, validation) once, in `packages/fastendpoints`,
  using its own `tests/sample.yaml`.
- In `services/api`, only test handwritten code, such as `/me`, and that the migrations match the models.
- If an endpoint needs behaviour that `api.yaml` cannot express, prefer a new `fastendpoints` option
  over a workaround in the service.
