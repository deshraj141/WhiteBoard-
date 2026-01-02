const rooms = {};
const roomChatMessages = {};
const privateMessages = {};
const broadcastRoomState = (io, roomId) => {
  const room = rooms[roomId];
  if (!room) return;

  const participants = Object.entries(room.participants).map(
    ([id, participant]) => {
      const participantCopy = {
        name: String(participant.name || ''),
        role: String(participant.role || ''),
        canDraw: Boolean(participant.canDraw !== undefined ? participant.canDraw : true),
      };

      const participantData = {
        id: String(id),
        name: participantCopy.name,
        role: participantCopy.role,
        canDraw: participantCopy.canDraw,
        isOwner: room.owner === id,
      };

      return participantData;
    }
  );

  console.log(`Broadcasting room state for ${roomId}:`, participants.map(p => `${p.name} (${p.id}): canDraw=${p.canDraw}, owner=${p.isOwner}`));
  console.log(`Room participants in memory:`, Object.entries(room.participants).map(([id, p]) => `${p.name} (${id})`));
  io.to(roomId).emit("room-state", { roomId, owner: room.owner, participants });
};

module.exports = (io) => {
  io.on("connection", (socket) => {
    console.log("User connected:", socket.id);

    socket.on("create-room", ({ roomId, name, role }) => {
      const ownerName = String(name || '');
      const ownerRole = String(role || '');

      rooms[roomId] = {
        owner: socket.id,
        participants: {
          [socket.id]: {
            name: ownerName,
            role: ownerRole,
            canDraw: true
          },
        },
      };

      socket.join(roomId);
      console.log(`Room ${roomId} created by ${socket.id} (${ownerName}, ${ownerRole})`);
      console.log(`Room participants after creation:`, Object.entries(rooms[roomId].participants).map(([id, p]) => `${p.name} (${id})`));

      roomChatMessages[roomId] = [];

      broadcastRoomState(io, roomId);
    });

    socket.on("join-room", ({ roomId, name, role }) => {
      const room = rooms[roomId];
      if (!room) {
        socket.emit("room-error", { message: "Room not found" });
        return;
      }

      socket.join(roomId);

      if (room.owner === socket.id) {
        const ownerParticipant = room.participants[room.owner];
        if (ownerParticipant) {
          console.log(`Owner ${socket.id} (${ownerParticipant.name}) already in room ${roomId}, preserving original data`);
          broadcastRoomState(io, roomId);
          return;
        }
      }

      const existingParticipant = room.participants[socket.id];

      if (existingParticipant) {
        console.log(`User ${socket.id} already in room ${roomId}, preserving all data (name: ${existingParticipant.name}, role: ${existingParticipant.role}, canDraw: ${existingParticipant.canDraw})`);
        broadcastRoomState(io, roomId);
        return;
      }

      room.participants[socket.id] = {
        name: String(name || ''),
        role: String(role || ''),
        canDraw: true
      };

      console.log(`New user ${socket.id} (${name}, ${role}) joined room ${roomId} with canDraw: true`);
      console.log(`Room ${roomId} participants before broadcast:`, Object.entries(room.participants).map(([id, p]) => `${p.name} (${id})`));

      if (!roomChatMessages[roomId]) {
        roomChatMessages[roomId] = [];
      }

      socket.emit("chat-history", roomChatMessages[roomId]);

      io.to(roomId).emit("user-joined", { userId: socket.id, name: name });

      broadcastRoomState(io, roomId);
    });

    socket.on("leave-room", (roomId) => {
      const room = rooms[roomId];
      if (!room) return;

      socket.leave(roomId);
      delete room.participants[socket.id];

      if (room.owner === socket.id) {
        const remaining = Object.keys(room.participants);
        room.owner = remaining[0] || null;
      }

      if (!room.owner || Object.keys(room.participants).length === 0) {
        delete rooms[roomId];
        return;
      }

      broadcastRoomState(io, roomId);
      console.log(`User ${socket.id} left room ${roomId}`);
    });

    socket.on("toggle-draw-permission", ({ roomId, targetId, canDraw }) => {
      const room = rooms[roomId];
      if (!room) {
        console.log("Toggle failed: room not found", roomId);
        return;
      }
      if (room.owner !== socket.id) {
        console.log("Toggle failed: not owner", { owner: room.owner, requester: socket.id });
        return;
      }
      if (!room.participants[targetId]) {
        console.log("Toggle failed: participant not found", { targetId, participants: Object.keys(room.participants) });
        return;
      }

      const oldValue = room.participants[targetId].canDraw;
      room.participants[targetId].canDraw = Boolean(canDraw); // Ensure boolean
      console.log(`Draw permission changed for ${targetId} (${room.participants[targetId].name}) in room ${roomId}: ${oldValue} -> ${room.participants[targetId].canDraw}`);
      broadcastRoomState(io, roomId);
    });

    socket.on("draw", ({ roomId, ...data }) => {
      const room = rooms[roomId];
      if (!room) return;

      const participant = room.participants[socket.id];
      if (!participant || !participant.canDraw) return;

      socket.to(roomId).emit("draw", data);
    });

    socket.on("stroke-end", ({ roomId, ...data }) => {
      const room = rooms[roomId];
      if (!room) return;

      const participant = room.participants[socket.id];
      if (!participant || !participant.canDraw) return;

      socket.to(roomId).emit("stroke-end", data);
    });

    socket.on("draw-shape", ({ roomId, ...data }) => {
      const room = rooms[roomId];
      if (!room) return;

      const participant = room.participants[socket.id];
      if (!participant || !participant.canDraw) return;

      socket.to(roomId).emit("draw-shape", data);
    });

    socket.on("clear-board", (roomId) => {
      const room = rooms[roomId];
      if (!room || room.owner !== socket.id) return;

      io.to(roomId).emit("clear-board");
      console.log(`Board cleared in room ${roomId}`);
    });

    socket.on("send-message", (messageData) => {
      const { roomId, senderName, senderId, text, timestamp } = messageData;

      const room = rooms[roomId];
      if (!room || !room.participants[senderId]) {
        console.log(`Message rejected - room or participant not found`, { roomId, senderId });
        return;
      }

      const message = {
        roomId,
        senderName,
        senderId,
        text: text.substring(0, 500),
        timestamp,
      };

      if (!roomChatMessages[roomId]) {
        roomChatMessages[roomId] = [];
      }
      roomChatMessages[roomId].push(message);

      if (roomChatMessages[roomId].length > 100) {
        roomChatMessages[roomId].shift();
      }

      io.to(roomId).emit("receive-message", message);
      console.log(`Message in room ${roomId} from ${senderName}: ${text.substring(0, 50)}...`);
    });

    socket.on("send-private-message", (messageData) => {
      const { roomId, senderName, senderId, recipientId, recipientName, text, timestamp } = messageData;

      const room = rooms[roomId];
      if (!room || !room.participants[senderId] || !room.participants[recipientId]) {
        console.log(`Private message rejected - room or participant not found`, { roomId, senderId, recipientId });
        return;
      }

      const message = {
        roomId,
        senderName,
        senderId,
        recipientId,
        recipientName,
        text: text.substring(0, 500),
        timestamp,
      };

      const chatKey = [senderId, recipientId].sort().join("-");

      if (!privateMessages[roomId]) {
        privateMessages[roomId] = {};
      }

      if (!privateMessages[roomId][chatKey]) {
        privateMessages[roomId][chatKey] = [];
      }
      privateMessages[roomId][chatKey].push(message);

      if (privateMessages[roomId][chatKey].length > 100) {
        privateMessages[roomId][chatKey].shift();
      }

      io.to(recipientId).emit("receive-private-message", message);
      socket.emit("receive-private-message", message);

      console.log(`Private message in room ${roomId} from ${senderName} to ${recipientName}: ${text.substring(0, 50)}...`);
    });

    socket.on("get-private-chat-history", ({ roomId, targetId }) => {
      const chatKey = [socket.id, targetId].sort().join("-");

      if (!privateMessages[roomId] || !privateMessages[roomId][chatKey]) {
        socket.emit("private-chat-history", { userId: targetId, messages: [] });
        return;
      }

      socket.emit("private-chat-history", {
        userId: targetId,
        messages: privateMessages[roomId][chatKey],
      });
    });

    socket.on("disconnecting", () => {
      for (const roomId of socket.rooms) {
        if (roomId === socket.id) continue;
        const room = rooms[roomId];
        if (!room) continue;
        delete room.participants[socket.id];

        if (room.owner === socket.id) {
          const remaining = Object.keys(room.participants);
          room.owner = remaining[0] || null;
        }

        if (!room.owner || Object.keys(room.participants).length === 0) {
          delete rooms[roomId];
        } else {
          broadcastRoomState(io, roomId);
        }
      }
    });

    socket.on("offer", ({ to, offer, roomId, from }) => {
      const room = rooms[roomId];
      if (!room || !room.participants[from] || !room.participants[to]) {
        console.log("Offer rejected - room or participant not found");
        return;
      }

      io.to(to).emit("offer", { from, offer });
      console.log(`Offer from ${from} to ${to} in room ${roomId}`);
    });

    socket.on("answer", ({ to, answer, roomId, from }) => {
      const room = rooms[roomId];
      if (!room || !room.participants[from] || !room.participants[to]) {
        console.log("Answer rejected - room or participant not found");
        return;
      }

      io.to(to).emit("answer", { from, answer });
      console.log(`Answer from ${from} to ${to} in room ${roomId}`);
    });

    socket.on("ice-candidate", ({ to, candidate, roomId }) => {
      const room = rooms[roomId];
      if (!room || !room.participants[socket.id] || !room.participants[to]) {
        console.log("ICE candidate rejected - room or participant not found");
        return;
      }

      io.to(to).emit("ice-candidate", { from: socket.id, candidate });
      console.log(`ICE candidate from ${socket.id} to ${to} in room ${roomId}`);
    });

    socket.on("media-state-change", ({ roomId, userId, userName, audioOn, videoOn, screenSharing }) => {
      const room = rooms[roomId];
      if (!room || !room.participants[userId]) {
        console.log("Media state change rejected - room or participant not found");
        return;
      }

      io.to(roomId).emit("media-state-change", {
        userId,
        userName,
        audioOn,
        videoOn,
        screenSharing,
      });

      console.log(`Media state changed for ${userName} in room ${roomId}: audio=${audioOn}, video=${videoOn}, screen=${screenSharing}`);
    });

    socket.on("user-joined", ({ roomId }) => {
      const room = rooms[roomId];
      if (!room || !room.participants[socket.id]) {
        return;
      }

      socket.to(roomId).emit("user-joined", { userId: socket.id });
      console.log(`User ${socket.id} joined for WebRTC in room ${roomId}`);
    });
  });
};
