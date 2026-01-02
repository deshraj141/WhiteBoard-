import { useEffect } from "react";
import { socket } from "../socket";
import { useMedia } from "../contexts/MediaContext";

export default function MediaControls({ roomId, userName, userId }) {
  const {
    isAudioOn,
    isVideoOn,
    isScreenSharing,
    videoRef,
    toggleAudio,
    toggleVideo,
    toggleScreenShare,
  } = useMedia();

  // Listen for remote media state changes
  useEffect(() => {
    socket.on("media-state-change", (data) => {
      console.log("Remote user media state:", data);
      // You can update UI to show which users have audio/video/screen enabled
    });

    return () => {
      socket.off("media-state-change");
    };
  }, []);

  return (
    <div className="fixed bottom-6 left-6 z-50 flex flex-col gap-4">
      {/* Local Video Preview */}
      {isVideoOn && (
        <div className="w-40 h-32 bg-gradient-to-br from-gray-900 to-black rounded-xl overflow-hidden shadow-2xl border-2 border-blue-500">
          <video
            ref={videoRef}
            autoPlay
            playsInline
            muted
            className="w-full h-full object-cover"
          />
          <div className="absolute bottom-2 left-2 text-xs font-semibold text-white bg-black bg-opacity-60 px-3 py-1 rounded-full">
            🎥 You
          </div>
          {isAudioOn && (
            <div className="absolute top-2 left-2 w-2 h-2 bg-green-500 rounded-full animate-pulse"></div>
          )}
        </div>
      )}

      {/* Media Controls */}
      <div className="flex gap-3 bg-gradient-to-r from-gray-800 to-gray-900 rounded-2xl shadow-2xl p-4 border border-gray-700 backdrop-blur-md">
        {/* Audio Toggle */}
        <button
          onClick={() => {
            if (!userId) {
              alert("Not connected yet. Please wait for socket connection.");
              return;
            }
            toggleAudio(roomId, userId, userName);
          }}
          className={`p-3 rounded-full transition-all duration-300 flex items-center justify-center transform hover:scale-110 ${
            isAudioOn
              ? "bg-gradient-to-br from-green-500 to-green-600 text-white shadow-lg shadow-green-500/50 hover:from-green-600 hover:to-green-700"
              : "bg-gradient-to-br from-red-500 to-red-600 text-white shadow-lg shadow-red-500/50 hover:from-red-600 hover:to-red-700"
          }`}
          title={isAudioOn ? "Mute" : "Unmute"}
        >
          {isAudioOn ? (
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 15c1.66 0 3-1.34 3-3V6c0-1.66-1.34-3-3-3s-3 1.34-3 3v6c0 1.66 1.34 3 3 3z" />
              <path d="M17 16.91c-1.48 1.46-3.51 2.36-5.7 2.36-2.29 0-4.4-.98-5.88-2.54l-1.42 1.41c1.63 1.63 3.87 2.64 6.3 2.64 2.75 0 5.27-1.12 7.07-2.92l-1.37-1.37z" />
            </svg>
          ) : (
            <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
              <path d="M12 15c1.66 0 3-1.34 3-3V6c0-1.66-1.34-3-3-3s-3 1.34-3 3v6c0 1.66 1.34 3 3 3z" />
              <path d="M17 16.91c-1.48 1.46-3.51 2.36-5.7 2.36-2.29 0-4.4-.98-5.88-2.54l-1.42 1.41c1.63 1.63 3.87 2.64 6.3 2.64 2.75 0 5.27-1.12 7.07-2.92l-1.37-1.37z" />
              <line
                x1="21"
                y1="4"
                x2="3"
                y2="22"
                stroke="currentColor"
                strokeWidth="2"
              />
            </svg>
          )}
        </button>

        {/* Video Toggle */}
        <button
          onClick={() => {
            if (!userId) {
              alert("Not connected yet. Please wait for socket connection.");
              return;
            }
            toggleVideo(roomId, userId, userName);
          }}
          className={`p-3 rounded-full transition-all duration-300 flex items-center justify-center transform hover:scale-110 ${
            isVideoOn
              ? "bg-gradient-to-br from-blue-500 to-blue-600 text-white shadow-lg shadow-blue-500/50 hover:from-blue-600 hover:to-blue-700"
              : "bg-gradient-to-br from-gray-600 to-gray-700 text-white shadow-lg hover:from-gray-700 hover:to-gray-800"
          }`}
          title={isVideoOn ? "Stop Video" : "Start Video"}
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
            <path d="M17 10.5V7c0 .55-.45 1-1 1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
          </svg>
        </button>

        {/* Screen Share Toggle */}
        <button
          onClick={() => {
            if (!userId) {
              alert("Not connected yet. Please wait for socket connection.");
              return;
            }
            toggleScreenShare(roomId, userId, userName);
          }}
          className={`p-3 rounded-full transition-all duration-300 flex items-center justify-center transform hover:scale-110 ${
            isScreenSharing
              ? "bg-gradient-to-br from-purple-500 to-purple-600 text-white shadow-lg shadow-purple-500/50 hover:from-purple-600 hover:to-purple-700"
              : "bg-gradient-to-br from-gray-600 to-gray-700 text-white shadow-lg hover:from-gray-700 hover:to-gray-800"
          }`}
          title={isScreenSharing ? "Stop Sharing" : "Share Screen"}
        >
          <svg className="w-6 h-6" fill="currentColor" viewBox="0 0 24 24">
            <path d="M19 3H5c-1.1 0-2 .9-2 2v14c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-5 9h-4v4h4v-4z" />
          </svg>
        </button>
      </div>

      {/* Status Indicators */}
      <div className="bg-gray-800 rounded-xl px-4 py-2 text-xs text-gray-300 border border-gray-700 space-y-1">
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              isAudioOn ? "bg-green-500 animate-pulse" : "bg-red-500"
            }`}
          ></div>
          <span>Audio: {isAudioOn ? "ON" : "OFF"}</span>
        </div>
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              isVideoOn ? "bg-blue-500 animate-pulse" : "bg-gray-500"
            }`}
          ></div>
          <span>Video: {isVideoOn ? "ON" : "OFF"}</span>
        </div>
        <div className="flex items-center gap-2">
          <div
            className={`w-2 h-2 rounded-full ${
              isScreenSharing ? "bg-purple-500 animate-pulse" : "bg-gray-500"
            }`}
          ></div>
          <span>Screen: {isScreenSharing ? "SHARING" : "OFF"}</span>
        </div>
      </div>
    </div>
  );
}
