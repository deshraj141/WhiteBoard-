import { useEffect, useState, useRef } from "react";
import { socket } from "../socket";

export default function PrivateChat({ roomId, userName, participants }) {
  const [privateChats, setPrivateChats] = useState({});
  const [selectedUser, setSelectedUser] = useState(null);
  const [isOpen, setIsOpen] = useState(false);
  const [inputValue, setInputValue] = useState("");
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  // Auto-scroll to bottom when new messages arrive
  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  useEffect(() => {
    scrollToBottom();
  }, [selectedUser, privateChats]);

  useEffect(() => {
    if (!roomId) return;

    // Listen for private messages
    socket.on("receive-private-message", (data) => {
      const { senderId } = data;
      setPrivateChats((prev) => ({
        ...prev,
        [senderId]: [...(prev[senderId] || []), data],
      }));
    });

    // Listen for private chat history when opening a chat
    socket.on("private-chat-history", ({ userId, messages }) => {
      setPrivateChats((prev) => ({
        ...prev,
        [userId]: messages,
      }));
    });

    return () => {
      socket.off("receive-private-message");
      socket.off("private-chat-history");
    };
  }, [roomId]);

  const handleOpenPrivateChat = (participant) => {
    if (participant.id === socket.id) return; // Can't chat with yourself

    setSelectedUser(participant);
    setIsOpen(true);

    // Request chat history
    socket.emit("get-private-chat-history", {
      roomId,
      targetId: participant.id,
    });

    // Initialize chat if not exists
    if (!privateChats[participant.id]) {
      setPrivateChats((prev) => ({
        ...prev,
        [participant.id]: [],
      }));
    }
  };

  const handleSendPrivateMessage = (e) => {
    e.preventDefault();
    if (!inputValue.trim() || !selectedUser || !roomId) return;

    const messageData = {
      roomId,
      senderName: userName,
      senderId: socket.id,
      recipientId: selectedUser.id,
      recipientName: selectedUser.name,
      text: inputValue.trim(),
      timestamp: new Date().toLocaleTimeString("en-US", {
        hour: "2-digit",
        minute: "2-digit",
        hour12: true,
      }),
    };

    // Emit private message to server
    socket.emit("send-private-message", messageData);

    // Clear input immediately
    setInputValue("");
    inputRef.current?.focus();
  };

  const currentMessages = selectedUser
    ? privateChats[selectedUser.id] || []
    : [];

  // Get unread count
  const unreadCount = Object.values(privateChats).reduce(
    (total, msgs) =>
      total + msgs.filter((m) => m.senderId !== socket.id).length,
    0
  );

  return (
    <div className="fixed bottom-4 left-4 z-50">
      {/* Private Chat Button */}
      {!isOpen && (
        <button
          onClick={() => setIsOpen(true)}
          className="relative w-14 h-14 bg-gradient-to-r from-purple-500 to-purple-600 hover:from-purple-600 hover:to-purple-700 text-white rounded-full shadow-lg flex items-center justify-center transition-all duration-300 hover:scale-110"
          title="Private Messages"
        >
          <svg
            className="w-6 h-6"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M3 8l7.89 5.26a2 2 0 002.22 0L21 8M5 19h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
            />
          </svg>
          {unreadCount > 0 && (
            <span className="absolute top-0 right-0 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-white transform translate-x-1 -translate-y-1 bg-purple-600 rounded-full">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </button>
      )}

      {/* Private Chat Window */}
      {isOpen && (
        <div className="absolute bottom-16 left-0 w-96 h-[500px] bg-white rounded-lg shadow-2xl flex flex-col overflow-hidden border border-gray-200">
          {!selectedUser ? (
            // Users List View
            <>
              <div className="bg-gradient-to-r from-purple-500 to-purple-600 text-white p-4 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-lg">Private Messages</h3>
                  <p className="text-xs text-purple-100">
                    Select someone to chat
                  </p>
                </div>
                <button
                  onClick={() => setIsOpen(false)}
                  className="text-white hover:bg-purple-700 rounded-full p-1 transition-colors"
                  title="Close"
                >
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M6 18L18 6M6 6l12 12"
                    />
                  </svg>
                </button>
              </div>

              {/* Participants List */}
              <div className="flex-1 overflow-y-auto p-3 bg-gray-50 space-y-2">
                {participants
                  .filter((p) => p.id !== socket.id) // Exclude yourself
                  .map((participant) => (
                    <button
                      key={participant.id}
                      onClick={() => handleOpenPrivateChat(participant)}
                      className="w-full text-left px-4 py-3 rounded-lg bg-white hover:bg-purple-50 border border-gray-200 hover:border-purple-300 transition-colors"
                    >
                      <div className="flex items-center justify-between">
                        <div>
                          <p className="font-semibold text-gray-900">
                            {participant.name}
                          </p>
                          <p className="text-xs text-gray-500">
                            {participant.role}
                          </p>
                        </div>
                        {privateChats[participant.id]?.some(
                          (m) => m.senderId !== socket.id
                        ) && (
                          <span className="w-2 h-2 bg-purple-600 rounded-full"></span>
                        )}
                      </div>
                    </button>
                  ))}
              </div>
            </>
          ) : (
            // Chat View
            <>
              <div className="bg-gradient-to-r from-purple-500 to-purple-600 text-white p-4 flex items-center justify-between">
                <div>
                  <h3 className="font-bold text-lg">{selectedUser.name}</h3>
                  <p className="text-xs text-purple-100">Private chat</p>
                </div>
                <button
                  onClick={() => setSelectedUser(null)}
                  className="text-white hover:bg-purple-700 rounded-full p-1 transition-colors"
                  title="Back to list"
                >
                  <svg
                    className="w-5 h-5"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M15 19l-7-7 7-7"
                    />
                  </svg>
                </button>
              </div>

              {/* Messages Container */}
              <div className="flex-1 overflow-y-auto p-4 bg-gray-50 space-y-3">
                {currentMessages.length === 0 ? (
                  <div className="flex items-center justify-center h-full text-gray-400">
                    <p className="text-center text-sm">
                      No messages yet. Start a conversation!
                    </p>
                  </div>
                ) : (
                  currentMessages.map((msg, index) => {
                    const isOwn = msg.senderId === socket.id;
                    return (
                      <div
                        key={index}
                        className={`flex ${
                          isOwn ? "justify-end" : "justify-start"
                        }`}
                      >
                        <div
                          className={`max-w-xs px-4 py-2 rounded-lg ${
                            isOwn
                              ? "bg-purple-500 text-white rounded-br-none"
                              : "bg-white text-gray-800 rounded-bl-none border border-gray-200"
                          }`}
                        >
                          <p className="text-sm break-words">{msg.text}</p>
                          <p
                            className={`text-xs mt-1 ${
                              isOwn ? "text-purple-100" : "text-gray-400"
                            }`}
                          >
                            {msg.timestamp}
                          </p>
                        </div>
                      </div>
                    );
                  })
                )}
                <div ref={messagesEndRef} />
              </div>

              {/* Input Area */}
              <form
                onSubmit={handleSendPrivateMessage}
                className="border-t border-gray-200 p-3 bg-white flex gap-2"
              >
                <input
                  ref={inputRef}
                  type="text"
                  value={inputValue}
                  onChange={(e) => setInputValue(e.target.value)}
                  placeholder="Type a message..."
                  className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-purple-500 focus:border-transparent text-sm"
                />
                <button
                  type="submit"
                  disabled={!inputValue.trim()}
                  className="bg-purple-500 hover:bg-purple-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg transition-colors flex items-center gap-1"
                  title="Send Message"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth={2}
                      d="M12 19l9 2-9-18-9 18 9-2zm0 0v-8"
                    />
                  </svg>
                </button>
              </form>
            </>
          )}
        </div>
      )}
    </div>
  );
}
