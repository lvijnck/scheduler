# Run `make` to list all commands.

.DEFAULT_GOAL := help
.PHONY: install dev build test lint help

install: ## Install all dependencies
	npm ci

dev: ## Start the site on http://localhost:3002, with hot reload
	npm run dev

build: ## Build the site as plain files in out/
	npm run build

test: ## Run the tests
	npm test

lint: ## Check style and types
	npm run lint

help: ## Show this list
	@awk 'BEGIN {FS = ":.*## "} /^[a-z-]+:.*## / {printf "  make %-10s %s\n", $$1, $$2}' $(MAKEFILE_LIST)
