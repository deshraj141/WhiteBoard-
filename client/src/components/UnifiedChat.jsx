import { useEffect, useState, useRef } from "react";
import { socket } from "../socket";

export default function UnifiedChat({ roomId, userName, participants }) {
  const [groupMessages, setGroupMessages] = useState([]);
  const [privateChats, setPrivateChats] = useState({}); // { userId: [messages] }
  const [selectedUser, setSelectedUser] = useState(null); // null for group chat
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
  }, [selectedUser, groupMessages, privateChats]);

  useEffect(() => {
    if (!roomId) return;

    // Listen for group messages
    socket.on("receive-message", (data) => {
      setGroupMessages((prev) => [...prev, data]);
    });

    // Listen for private messages
    socket.on("receive-private-message", (data) => {
      const otherUserId =
        data.senderId === socket.id ? data.recipientId : data.senderId;
      setPrivateChats((prev) => ({
        ...prev,
        [otherUserId]: [...(prev[otherUserId] || []), data],
      }));
    });

    // Listen for chat history
    socket.on("chat-history", (chatMessages) => {
      setGroupMessages(chatMessages || []);
    });

    // Listen for private chat history
    socket.on("private-chat-history", ({ userId, messages }) => {
      setPrivateChats((prev) => ({
        ...prev,
        [userId]: messages,
      }));
    });

    return () => {
      socket.off("receive-message");
      socket.off("receive-private-message");
      socket.off("chat-history");
      socket.off("private-chat-history");
    };
  }, [roomId]);

  const handleOpenGroupChat = () => {
    setSelectedUser(null);
    setIsOpen(true);
  };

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

  const handleSendMessage = (e) => {
    e.preventDefault();
    if (!inputValue.trim() || !roomId) return;

    if (selectedUser === null) {
      // Send group message
      const messageData = {
        roomId,
        senderName: userName,
        senderId: socket.id,
        text: inputValue.trim(),
        timestamp: new Date().toLocaleTimeString("en-US", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: true,
        }),
      };
      socket.emit("send-message", messageData);
    } else {
      // Send private message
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
      socket.emit("send-private-message", messageData);
    }

    setInputValue("");
    inputRef.current?.focus();
  };

  const currentMessages =
    selectedUser === null ? groupMessages : privateChats[selectedUser.id] || [];

  // Calculate unread counts
  const unreadGroupMessages = groupMessages.filter(
    (m) => m.senderId !== socket.id
  ).length;
  const unreadPrivateCount = Object.values(privateChats).reduce(
    (total, msgs) =>
      total + msgs.filter((m) => m.senderId !== socket.id).length,
    0
  );
  const totalUnread = unreadGroupMessages + unreadPrivateCount;

  return (
    <div className="fixed bottom-4 right-4 z-50">
      {/* Chat Toggle Button */}
      {!isOpen && (
        <button
          onClick={() => handleOpenGroupChat()}
          className="relative w-14 h-14 bg-gradient-to-r from-blue-500 to-blue-600 hover:from-blue-600 hover:to-blue-700 text-white rounded-full shadow-lg flex items-center justify-center transition-all duration-300 hover:scale-110"
          title="Open Chat"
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
              d="M8 12h.01M12 12h.01M16 12h.01M21 12c0 4.418-4.03 8-9 8a9.863 9.863 0 01-4.255-.949L3 20l1.395-3.72C3.512 15.042 3 13.574 3 12c0-4.418 4.03-8 9-8s9 3.582 9 8z"
            />
          </svg>
          {totalUnread > 0 && (
            <span className="absolute top-0 right-0 inline-flex items-center justify-center px-2 py-1 text-xs font-bold leading-none text-white transform translate-x-1 -translate-y-1 bg-red-500 rounded-full">
              {totalUnread > 99 ? "99+" : totalUnread}
            </span>
          )}
        </button>
      )}

      {/* Chat Window */}
      {isOpen && (
        <div className="absolute bottom-16 right-0 w-96 h-[500px] bg-white rounded-lg shadow-2xl flex flex-col overflow-hidden border border-gray-200">
          {/* Header */}
          <div className="bg-gradient-to-r from-blue-500 to-blue-600 text-white p-4 flex items-center justify-between">
            <div>
              <h3 className="font-bold text-lg">
                {selectedUser === null
                  ? "Group Chat"
                  : `Chat with ${selectedUser.name}`}
              </h3>
              <p className="text-xs text-blue-100">
                {selectedUser === null
                  ? `${participants.length} participant${
                      participants.length !== 1 ? "s" : ""
                    }`
                  : "Private conversation"}
              </p>
            </div>
            <button
              onClick={() => setIsOpen(false)}
              className="text-white hover:bg-blue-700 rounded-full p-1 transition-colors"
              title="Close Chat"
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

          {/* Chat Mode Tabs */}
          {selectedUser === null && (
            <div className="bg-gray-100 p-3 border-b border-gray-200 flex gap-2 overflow-x-auto">
              <button
                onClick={() => handleOpenGroupChat()}
                className="px-3 py-1 text-sm font-medium text-white bg-blue-500 rounded-full whitespace-nowrap"
              >
                Group
              </button>
              {participants
                .filter((p) => p.id !== socket.id)
                .slice(0, 3)
                .map((participant) => (
                  <button
                    key={participant.id}
                    onClick={() => handleOpenPrivateChat(participant)}
                    className="px-3 py-1 text-sm font-medium bg-white text-gray-700 border border-gray-300 rounded-full hover:bg-gray-100 whitespace-nowrap transition-colors"
                  >
                    {participant.name}
                    {privateChats[participant.id]?.some(
                      (m) => m.senderId !== socket.id
                    ) && (
                      <span className="ml-1 w-2 h-2 bg-red-500 rounded-full inline-block"></span>
                    )}
                  </button>
                ))}
              {participants.filter((p) => p.id !== socket.id).length > 3 && (
                <button
                  onClick={() => {
                    setSelectedUser(null);
                    // Show a simple selector in messages area
                  }}
                  className="px-3 py-1 text-sm font-medium bg-white text-gray-700 border border-gray-300 rounded-full hover:bg-gray-100 whitespace-nowrap"
                >
                  +{participants.filter((p) => p.id !== socket.id).length - 3}{" "}
                  more
                </button>
              )}
            </div>
          )}

          {/* Back Button for Private Chat */}
          {selectedUser !== null && (
            <div className="bg-gray-100 p-2 border-b border-gray-200">
              <button
                onClick={() => setSelectedUser(null)}
                className="px-3 py-1 text-sm font-medium bg-white text-gray-700 border border-gray-300 rounded-lg hover:bg-gray-100 transition-colors flex items-center gap-1"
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
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
                Back to Chats
              </button>
            </div>
          )}

          {/* Messages Container */}
          <div className="flex-1 overflow-y-auto p-4 bg-gray-50 space-y-3">
            {currentMessages.length === 0 ? (
              <div className="flex items-center justify-center h-full text-gray-400">
                <p className="text-center text-sm">
                  {selectedUser === null
                    ? "No group messages yet. Start the conversation!"
                    : "No private messages yet. Say hello!"}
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
                          ? "bg-blue-500 text-white rounded-br-none"
                          : "bg-white text-gray-800 rounded-bl-none border border-gray-200"
                      }`}
                    >
                      {!isOwn && selectedUser === null && (
                        <p className="text-xs font-semibold text-gray-600 mb-1">
                          {msg.senderName}
                        </p>
                      )}
                      <p className="text-sm break-words">{msg.text}</p>
                      <p
                        className={`text-xs mt-1 ${
                          isOwn ? "text-blue-100" : "text-gray-400"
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
            onSubmit={handleSendMessage}
            className="border-t border-gray-200 p-3 bg-white flex gap-2"
          >
            <input
              ref={inputRef}
              type="text"
              value={inputValue}
              onChange={(e) => setInputValue(e.target.value)}
              placeholder={
                selectedUser === null
                  ? "Type a group message..."
                  : `Message ${selectedUser.name}...`
              }
              className="flex-1 px-3 py-2 border border-gray-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-transparent text-sm"
            />
            <button
              type="submit"
              disabled={!inputValue.trim()}
              className="bg-blue-500 hover:bg-blue-600 disabled:bg-gray-300 disabled:cursor-not-allowed text-white px-4 py-2 rounded-lg transition-colors flex items-center gap-1"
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
        </div>
      )}
    </div>
  );
}
