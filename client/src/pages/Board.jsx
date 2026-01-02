import { useEffect, useMemo, useState, useRef } from "react";
import { useNavigate } from "react-router-dom";
import { socket } from "../socket";
import Whiteboard from "../components/Whiteboard";
import UnifiedChat from "../components/UnifiedChat";
import MediaControls from "../components/MediaControls";
import VideoCall from "../components/VideoCall";
import { MediaProvider } from "../contexts/MediaContext";

const generateRoomId = () =>
  Math.random().toString(36).substring(2, 8).toUpperCase();

export default function Board() {
  const navigate = useNavigate();

  const initialName =
    sessionStorage.getItem("userName") || localStorage.getItem("name") || "";
  const initialRole =
    sessionStorage.getItem("userRole") || localStorage.getItem("role") || "";

  const userNameRef = useRef(initialName);
  const userRoleRef = useRef(initialRole);

  const [userName, setUserName] = useState(userNameRef.current);
  const [userRole, setUserRole] = useState(userRoleRef.current);

  const [roomId, setRoomId] = useState("");
  const [joined, setJoined] = useState(false);
  const [participants, setParticipants] = useState([]);
  const [isOwner, setIsOwner] = useState(false);
  const [error, setError] = useState("");
  const [myId, setMyId] = useState("");
  const [isCreating, setIsCreating] = useState(false);
  const [isConnected, setIsConnected] = useState(socket.connected);

  const me = useMemo(() => {
    if (!myId) return null;
    return participants.find((p) => p.id === myId);
  }, [participants, myId]);

  const canDraw = useMemo(() => {
    if (!joined) return false;
    if (isOwner) return true;
    if (me) return me.canDraw !== false;
    return false;
  }, [joined, isOwner, me]);

  useEffect(() => {
    const storedName =
      sessionStorage.getItem("userName") || localStorage.getItem("name");
    const storedRole =
      sessionStorage.getItem("userRole") || localStorage.getItem("role");

    if (!localStorage.getItem("token") || !storedName || !storedRole) {
      navigate("/");
      return;
    }

    userNameRef.current = storedName;
    userRoleRef.current = storedRole;
    setUserName(storedName);
    setUserRole(storedRole);

    sessionStorage.setItem("userName", storedName);
    sessionStorage.setItem("userRole", storedRole);

    if (!socket.connected) socket.connect();

    socket.on("connect", () => {
      setMyId(socket.id);
      setIsConnected(true);
    });

    socket.on("disconnect", () => setIsConnected(false));

    socket.on("room-state", ({ roomId, owner, participants }) => {
      setRoomId(roomId);
      setParticipants(participants);
      setIsOwner(owner === socket.id);
      setJoined(true);
      setIsCreating(false);
      sessionStorage.setItem("currentRoomId", roomId);
    });

    socket.on("room-error", ({ message }) => {
      setError(message);
      sessionStorage.removeItem("currentRoomId");
    });

    return () => {
      socket.off("connect");
      socket.off("disconnect");
      socket.off("room-state");
      socket.off("room-error");
    };
  }, [navigate]);

  const createRoom = () => {
    (async () => {
      const id = generateRoomId();
      setRoomId(id);
      setIsCreating(true);

      // Ensure socket is connected before emitting
      await new Promise((resolve) => {
        if (socket.connected) return resolve();
        socket.once("connect", resolve);
        socket.connect();
      });

      socket.emit("create-room", {
        roomId: id,
        name: userNameRef.current,
        role: userRoleRef.current,
      });
    })();
  };

  const joinRoom = () => {
    if (!roomId.trim()) return;

    (async () => {
      // Ensure socket is connected before joining
      await new Promise((resolve) => {
        if (socket.connected) return resolve();
        socket.once("connect", resolve);
        socket.connect();
      });

      socket.emit("join-room", {
        roomId: roomId.trim(),
        name: userNameRef.current,
        role: userRoleRef.current,
      });
    })();
  };

  const leaveRoom = () => {
    socket.emit("leave-room", roomId);
    setJoined(false);
    setRoomId("");
    setParticipants([]);
    setIsOwner(false);
    sessionStorage.removeItem("currentRoomId");
  };

  const clearBoard = () => {
    if (isOwner && window.confirm("Clear board?")) {
      socket.emit("clear-board", roomId);
    }
  };

  const logout = () => {
    socket.emit("leave-room", roomId);
    localStorage.clear();
    sessionStorage.clear();
    socket.disconnect();
    navigate("/");
  };

  const togglePermission = (targetId, canDraw) => {
    socket.emit("toggle-draw-permission", {
      roomId,
      targetId,
      canDraw,
    });
  };

  return (
    <div className="min-h-screen bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-indigo-100 via-slate-50 to-white">
      {/* Header */}
      <header className="sticky top-0 z-40 bg-white/80 backdrop-blur-xl border-b border-gray-200 shadow-sm">
        <div className="max-w-7xl mx-auto px-6 py-5 flex justify-between items-center">
          <div className="flex items-center gap-6">
            <h1 className="text-3xl font-black tracking-tight text-gray-900">
              Whiteboard
            </h1>
            <span className="px-4 py-2 rounded-full bg-gradient-to-r from-blue-100 to-indigo-100 text-indigo-800 font-bold text-sm">
              {userRole === "teacher" ? "👨‍🏫 Teacher" : "👨‍🎓 Student"}
            </span>
            <span className="flex items-center gap-2 text-sm font-medium text-gray-600">
              <span
                className={`w-3 h-3 rounded-full ${
                  isConnected ? "bg-green-500" : "bg-red-500 animate-pulse"
                }`}
              />
              {isConnected ? "Connected" : "Disconnected"}
            </span>
          </div>

          <div className="flex items-center gap-6">
            <span className="font-medium text-gray-700">
              Welcome, {userName}
            </span>
            <button
              onClick={logout}
              className="px-6 py-3 rounded-xl bg-gradient-to-r from-red-600 to-red-700 text-white font-semibold shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition"
            >
              Logout
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-7xl mx-auto px-6 py-12">
        {!joined ? (
          <div className="max-w-2xl mx-auto bg-white/90 backdrop-blur-xl p-12 rounded-2xl shadow-[0_30px_60px_rgba(0,0,0,0.15)] space-y-10">
            <h2 className="text-3xl font-extrabold text-center text-gray-900">
              Create or Join a Room
            </h2>

            {error && (
              <div className="bg-red-50 text-red-700 border border-red-200 px-6 py-4 rounded-xl">
                {error}
              </div>
            )}

            <div className="grid gap-6 sm:grid-cols-2">
              <button
                onClick={createRoom}
                className="py-4 rounded-xl bg-gradient-to-r from-indigo-600 to-indigo-700 text-white font-semibold shadow-xl hover:shadow-2xl hover:-translate-y-0.5 transition"
              >
                Create Room
              </button>

              <div className="space-y-4">
                <input
                  value={roomId}
                  onChange={(e) => setRoomId(e.target.value.toUpperCase())}
                  placeholder="ROOM ID"
                  className="w-full px-5 py-3 rounded-xl border border-gray-300 focus:ring-2 focus:ring-indigo-500"
                />
                <button
                  onClick={joinRoom}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-green-600 to-green-700 text-white font-semibold shadow-xl hover:shadow-2xl hover:-translate-y-0.5 transition"
                >
                  Join Room
                </button>
              </div>
            </div>

            {isCreating && (
              <p className="text-center text-gray-600 animate-pulse">
                Creating room…
              </p>
            )}
          </div>
        ) : (
          <MediaProvider>
            <div className="space-y-6">
              {/* Main Workspace */}
              <div className="grid lg:grid-cols-5 gap-6">
                {/* Video Call Panel */}
                <div className="lg:col-span-3 bg-gradient-to-br from-gray-900 to-gray-800 rounded-2xl shadow-2xl border border-gray-700 overflow-hidden">
                  <div className="p-4 border-b border-gray-700 flex items-center justify-between">
                    <h3 className="font-bold text-white flex items-center gap-2">
                      <span className="w-3 h-3 bg-red-500 rounded-full animate-pulse"></span>
                      Live Video
                    </h3>
                    <span className="text-sm text-gray-400">
                      {participants.length} participant
                      {participants.length !== 1 ? "s" : ""}
                    </span>
                  </div>
                  <div className="p-4 min-h-96">
                    <VideoCall
                      roomId={roomId}
                      userName={userName}
                      userId={myId}
                      participants={participants}
                    />
                  </div>
                </div>

                {/* Participants Sidebar */}
                <aside className="lg:col-span-2 bg-white/95 backdrop-blur-xl p-6 rounded-2xl shadow-xl space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="font-bold text-gray-900 text-lg">
                      👥 Participants
                    </h3>
                    <span className="px-3 py-1 bg-indigo-100 text-indigo-700 text-sm font-bold rounded-full">
                      {participants.length}
                    </span>
                  </div>

                  <div className="space-y-3 max-h-96 overflow-y-auto">
                    {participants.map((p) => (
                      <div
                        key={p.id}
                        className="flex justify-between items-center px-4 py-3 rounded-xl bg-gradient-to-r from-gray-50 to-gray-100 border border-gray-200 shadow-sm hover:shadow-md transition"
                      >
                        <div className="flex-1">
                          <p className="font-semibold text-gray-900">
                            {p.name}
                          </p>
                          <div className="flex items-center gap-2 text-xs text-gray-600 mt-1">
                            <span
                              className={`px-2 py-1 rounded-full text-xs font-medium ${
                                p.role === "teacher"
                                  ? "bg-blue-100 text-blue-700"
                                  : "bg-green-100 text-green-700"
                              }`}
                            >
                              {p.role === "teacher"
                                ? "👨‍🏫 Teacher"
                                : "👨‍🎓 Student"}
                            </span>
                            {p.id === myId && (
                              <span className="bg-purple-100 text-purple-700 px-2 py-1 rounded-full">
                                You
                              </span>
                            )}
                          </div>
                        </div>

                        {isOwner && p.id !== myId && (
                          <button
                            onClick={() => togglePermission(p.id, !p.canDraw)}
                            className={`px-3 py-1.5 rounded-lg text-xs font-bold transition ${
                              p.canDraw
                                ? "bg-red-100 text-red-700 hover:bg-red-200"
                                : "bg-green-100 text-green-700 hover:bg-green-200"
                            }`}
                          >
                            {p.canDraw ? "🚫" : "✅"}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </aside>
              </div>

              {/* Whiteboard Section */}
              <section className="bg-white/95 backdrop-blur-xl p-6 rounded-2xl shadow-[0_25px_60px_rgba(0,0,0,0.18)]">
                <div className="flex justify-between items-center mb-6">
                  <div className="flex items-center gap-4">
                    <h2 className="text-2xl font-bold text-gray-900">
                      📊 Whiteboard
                    </h2>
                    <span className="px-4 py-2 rounded-full bg-indigo-100 text-indigo-700 font-mono font-bold">
                      {roomId}
                    </span>
                  </div>
                  <div className="flex gap-3">
                    {isOwner && (
                      <button
                        onClick={clearBoard}
                        className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-orange-500 to-orange-600 text-white font-bold shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition"
                      >
                        🗑️ Clear Board
                      </button>
                    )}
                    <button
                      onClick={leaveRoom}
                      className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-red-500 to-red-600 text-white font-bold shadow-lg hover:shadow-xl hover:-translate-y-0.5 transition"
                    >
                      👋 Leave
                    </button>
                  </div>
                </div>

                <Whiteboard roomId={roomId} name={userName} canDraw={canDraw} />
              </section>

              {/* Chat Component */}
              <section className="bg-white/95 backdrop-blur-xl p-6 rounded-2xl shadow-xl">
                <h3 className="text-xl font-bold text-gray-900 mb-4">
                  💬 Chat
                </h3>
                <UnifiedChat
                  roomId={roomId}
                  userName={userName}
                  participants={participants}
                />
              </section>

              {/* Media Controls - Floating */}
              <MediaControls
                roomId={roomId}
                userName={userName}
                userId={myId}
              />
            </div>
          </MediaProvider>
        )}
      </main>
    </div>
  );
}
