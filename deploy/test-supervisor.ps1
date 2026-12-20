# Run from the repository root with Docker Desktop in Linux container mode.
$ErrorActionPreference = 'Stop'
$image = 'codebot-supervisor-check:local'
docker build -q --tag $image .
if ($LASTEXITCODE -ne 0) { throw 'Docker build failed' }

# Both containers share a private loopback interface with no external network.
$redis = docker run -d --rm --network none redis:7-alpine
if ($LASTEXITCODE -ne 0) { throw 'Redis startup failed' }
try {
    $app = docker run -d --rm --network "container:$redis" --memory=512m --memory-swap=512m `
        -e SKIP_MIGRATIONS=true -e PORT=10000 `
        -e REDIS_URL=redis://127.0.0.1:6379/0 `
        -e CELERY_BROKER_URL=redis://127.0.0.1:6379/0 `
        -e CELERY_RESULT_BACKEND=redis://127.0.0.1:6379/1 `
        $image supervisord -c /app/deploy/supervisord.conf
    if ($LASTEXITCODE -ne 0) { throw 'App startup failed' }
    try {
        docker exec $app curl --retry 25 --retry-delay 2 --retry-connrefused -fs http://127.0.0.1:10000/api/health
        if ($LASTEXITCODE -ne 0) { throw 'API health check failed' }

        docker exec $app python -c "from apps.backend.bot.application.core.celery import celery_app; task = celery_app.send_task('dummy_ai_review', args=['check.py', 'modified', '+pass']); result = task.get(timeout=45); assert result['filename'] == 'check.py'; print('Celery result received')"
        if ($LASTEXITCODE -ne 0) { throw 'Celery round trip failed' }
        docker exec $app python -c "from pathlib import Path; workers = [p for p in Path('/proc').glob('[0-9]*/cmdline') if any(arg.endswith(b'/celery') for arg in p.read_bytes().split(bytes(1))[:2])]; assert workers and all(p.stat().st_uid != 0 for p in workers); print('Non-root worker confirmed')"
        if ($LASTEXITCODE -ne 0) { throw 'Worker user check failed' }
    } finally {
        docker stop -t 28 $app
    }
} finally {
    docker stop $redis
}
