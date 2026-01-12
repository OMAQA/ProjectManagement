#!/bin/sh

echo "=========================================="
echo "Starting container initialization..."
echo "=========================================="

# Run database schema push
# This is safe to run multiple times - it won't duplicate tables
echo "Running database migrations..."
if npm run db:push 2>&1; then
    echo "✓ Database schema initialized successfully"
else
    echo "⚠ Warning: Database migration encountered an issue"
    echo "This might happen if:"
    echo "  - Tables already exist (this is OK)"
    echo "  - Database is not ready yet"
    echo "  - Connection string is incorrect"
    echo ""
    echo "Continuing with application startup..."
fi

echo ""
echo "=========================================="
echo "Starting application server..."
echo "=========================================="
exec node dist/index.cjs
