from channels.generic.websocket import AsyncJsonWebsocketConsumer


class CoupleConsumer(AsyncJsonWebsocketConsumer):
    group_name: str | None = None

    async def connect(self):
        user = self.scope.get("user")
        if not user or not user.is_authenticated or not user.couple_id:
            await self.close(code=4401)
            return
        self.group_name = f"couple_{user.couple_id}"
        await self.channel_layer.group_add(self.group_name, self.channel_name)
        await self.accept()
        await self.send_json(
            {
                "type": "connected",
                "user_id": user.id,
                "couple_id": user.couple_id,
            }
        )

    async def disconnect(self, close_code):
        if self.group_name:
            await self.channel_layer.group_discard(self.group_name, self.channel_name)

    async def receive_json(self, content, **kwargs):
        if content.get("type") == "ping":
            await self.send_json({"type": "pong"})

    async def couple_event(self, event):
        await self.send_json(event["payload"])
