# SSE

from fastapi import APIRouter, Depends
from fastapi.responses import StreamingResponse
import os
import redis
import json
import asyncio
import time

router = APIRouter(prefix="/v2/chat/SSE", tags=["SSE"])

rq = redis.Redis(
    host=os.getenv("VALKEY_HOST", "localhost"),
    port=int(os.getenv("VALKEY_PORT", "6379")),
    db=0,
    decode_responses=True,
)


@router.post("/trade")
def create_trade(user_id: str, item_id: str):

    trade = {
        "user_id": user_id,
        "item_id": item_id,
        "status": "BUY",
        "comment": "I want to buy this item.",
    }

    # here might be some logic to save the trade to a database, etc.

    # then publish the trade to the Redis channel
    rq.publish("trade_channel", json.dumps(trade))

    return {"message": " your trade request has been sent."}


async def event_generator(user_id: int):
    pubsub = rq.pubsub()
    pubsub.subscribe("trade_channel")

    try:
        yield f"event: connected\ndata: {json.dumps({'user_id': user_id})}\n\n"
        last_keep_alive = time.monotonic()
        while True:
            message = pubsub.get_message(ignore_subscribe_messages=True)
            if message and message["type"] == "message":
                try:
                    data = json.loads(message["data"])
                except (TypeError, ValueError):
                    continue
                if isinstance(data, dict) and str(data.get("user_id")) == str(user_id):
                    yield f"data: {json.dumps(data)}\n\n"
            if time.monotonic() - last_keep_alive > 30:
                yield ": keep-alive\n\n"
                last_keep_alive = time.monotonic()
            await asyncio.sleep(0.5)
    finally:
        pubsub.unsubscribe("trade_channel")
        pubsub.close()


@router.get("/sse/trade/stream/{user_id}")
async def notification_stream(user_id: int):
    return StreamingResponse(
        event_generator(user_id),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )
    # return {'yes':'yes'}
