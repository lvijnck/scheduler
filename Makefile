# Run `make` to list all commands.

.DEFAULT_GOAL := help
.PHONY: up down reset logs ps token psql generate migration migrate install test test-api lint format help

##@ Run the scheduler

up: ## Start everything in the background
	docker compose -f deploy/docker-compose.yml up --build --detach --wait api
	@echo "API: http://localhost:8000/docs  Keycloak: http://localhost:8180 (admin / admin)"

down: ## Stop everything and keep the database
	docker compose -f deploy/docker-compose.yml down

reset: ## Stop everything and DELETE the local database
	docker compose -f deploy/docker-compose.yml down --volumes

logs: ## Follow the logs
	docker compose -f deploy/docker-compose.yml logs --follow

ps: ## Show what is running
	docker compose -f deploy/docker-compose.yml ps

##@ Try it out

token: ## Print an access token; choose a user with as=owner|manager|staff|visitor|admin
	@response=$$(curl --silent --fail http://localhost:8180/realms/scheduler/protocol/openid-connect/token \
		-d grant_type=password -d client_id=scheduler-cli \
		-d username=$(or $(as),owner)@example.com -d password=password) \
		|| { echo "No token: is the scheduler running, and does this user exist?" >&2; exit 1; }; \
	echo "$$response" | sed -E 's/.*"access_token":"([^"]+)".*/\1/'

psql: ## Open a database shell
	docker compose -f deploy/docker-compose.yml exec db psql -U scheduler

##@ Change the API

generate: ## Regenerate the code after editing services/api/api.yaml
	uv run --directory services/api fastendpoints generate

migration: ## Create a migration from model changes, needs `make up` first: make migration m="add phone"
	@test -n "$(m)" || { echo 'Describe the change: make migration m="add phone"'; exit 1; }
	DATABASE_URL=postgresql+asyncpg://scheduler:$${DB_PASSWORD:-scheduler}@localhost:5432/scheduler \
		uv run --directory services/api alembic revision --autogenerate -m "$(m)"

migrate: ## Apply new migrations to the local database
	docker compose -f deploy/docker-compose.yml run --rm --build migrate

##@ Check the code

install: ## Install all Python dependencies
	uv sync --all-packages

test: ## Run all tests (needs Docker)
	uv run --all-packages pytest

# Attach only these two: the run stops when an attached container exits, and migrate and seed always do.
test-api: ## Run the API tests against a temporary copy of everything
	docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.test.yml up --build \
		--abort-on-container-exit --exit-code-from tavern --attach api --attach tavern; \
	status=$$?; \
	[ $$status -eq 0 ] || docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.test.yml logs migrate seed; \
	docker compose -f deploy/docker-compose.yml -f deploy/docker-compose.test.yml down --volumes; \
	exit $$status

lint: ## Check style, formatting and generated code
	uv run ruff check .
	uv run ruff format --check .
	uv run --directory services/api fastendpoints check

format: ## Fix style and formatting
	uv run ruff check --fix .
	uv run ruff format .

help: ## Show this list
	@awk 'BEGIN {FS = ":.*## "} \
		/^##@/ {printf "\n%s\n", substr($$0, 5)} \
		/^[a-z-]+:.*## / {printf "  make %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)
