.PHONY: test lint format

test: ## Run all tests (needs Docker)
	uv run pytest

lint: ## Check style and formatting
	uv run ruff check .
	uv run ruff format --check .

format: ## Fix style and formatting
	uv run ruff check --fix .
	uv run ruff format .
