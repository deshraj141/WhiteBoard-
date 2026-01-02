import { useState, useEffect, useRef, useCallback, useMemo } from "react";
import { socket } from "../socket";
import { peerConnections } from "../webrtc/peerConnections";
import { useMedia } from "../contexts/MediaContext";

export default function VideoCall({ roomId, userName, userId, participants }) {
  const [remoteStreams, setRemoteStreams] = useState({});
  const [mediaState, setMediaState] = useState({});
  const [connectionStatus, setConnectionStatus] = useState({});
  const containerRef = useRef(null);
  
  const { localStream, screenStream } = useMedia();

  const ICE_SERVERS = useMemo(
    () => ({
      iceServers: [
        {
          urls: [
            "stun:stun.l.google.com:19302",
            "stun:stun1.l.google.com:19302",
            "stun:stun2.l.google.com:19305",
            "stun:stun3.l.google.com:19305",
          ],
        },
      ],
    }),
    []
  );

  // Initialize peer connection
  const createPeerConnection = useCallback(
    async (peerId) => {
      if (peerConnections[peerId]) {
        console.log("Peer connection already exists for", peerId);
        return peerConnections[peerId];
      }

      const peerConnection = new RTCPeerConnection(ICE_SERVERS);
      console.log(`Creating peer connection for ${peerId}`);

      // Add local tracks to the new peer connection
      if (localStream) {
        localStream.getTracks().forEach((track) => {
          peerConnection.addTrack(track, localStream);
        });
      }
      if (screenStream) {
          screenStream.getTracks().forEach((track) => {
              peerConnection.addTrack(track, screenStream);
          });
      }

      peerConnection.ontrack = (event) => {
        console.log("Received remote track:", event.track.kind, "from", peerId);
        setRemoteStreams((prev) => ({
          ...prev,
          [peerId]: event.streams[0],
        }));
        setConnectionStatus((prev) => ({
          ...prev,
          [peerId]: "connected",
        }));
      };

      peerConnection.onicecandidate = (event) => {
        if (event.candidate) {
          socket.emit("ice-candidate", {
            to: peerId,
            candidate: event.candidate,
            roomId,
          });
        }
      };

      peerConnection.onconnectionstatechange = () => {
        console.log(
          `Connection state for ${peerId}:`,
          peerConnection.connectionState
        );
        setConnectionStatus((prev) => ({
          ...prev,
          [peerId]: peerConnection.connectionState,
        }));

        if (
          peerConnection.connectionState === "failed" ||
          peerConnection.connectionState === "disconnected" ||
          peerConnection.connectionState === "closed"
        ) {
          peerConnection.close();
          delete peerConnections[peerId];
          setRemoteStreams((prev) => {
            const updated = { ...prev };
            delete updated[peerId];
            return updated;
          });
          setConnectionStatus((prev) => {
            const updated = { ...prev };
            delete updated[peerId];
            return updated;
          });
        }
      };

      peerConnection.onerror = (error) => {
        console.error(`Error in peer connection for ${peerId}:`, error);
      };

      peerConnections[peerId] = peerConnection;
      return peerConnection;
    },
    [ICE_SERVERS, roomId, localStream, screenStream]
  );

  // Create offer
  const createOffer = useCallback(
    async (peerId) => {
      try {
        let peerConnection = peerConnections[peerId];
        if (!peerConnection) {
          peerConnection = await createPeerConnection(peerId);
        }

        const offer = await peerConnection.createOffer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await peerConnection.setLocalDescription(offer);
        socket.emit("offer", { to: peerId, offer, roomId, from: userId });
        console.log("Sent offer to", peerId);
      } catch (error) {
        console.error("Error creating offer:", error);
      }
    },
    [createPeerConnection, roomId, userId]
  );

  // Create answer
  const createAnswer = useCallback(
    async (peerId, offer) => {
      try {
        let peerConnection = peerConnections[peerId];
        if (!peerConnection) {
          peerConnection = await createPeerConnection(peerId);
        }

        // Check signaling state before setting remote description
        if (
          peerConnection.signalingState === "stable" ||
          peerConnection.signalingState === "have-remote-offer"
        ) {
          await peerConnection.setRemoteDescription(
            new RTCSessionDescription(offer)
          );
        } else {
          console.warn(
            `Cannot set remote description. Current signaling state: ${peerConnection.signalingState}`
          );
          return;
        }

        const answer = await peerConnection.createAnswer({
          offerToReceiveAudio: true,
          offerToReceiveVideo: true,
        });
        await peerConnection.setLocalDescription(answer);
        socket.emit("answer", { to: peerId, answer, roomId, from: userId });
        console.log("Sent answer to", peerId);
      } catch (error) {
        console.error("Error creating answer:", error);
      }
    },
    [createPeerConnection, roomId, userId]
  );

  // Handle socket events
  useEffect(() => {
    if (!roomId || !userId) return;

    const handleOffer = async ({ from, offer }) => {
      console.log("Received offer from:", from);
      await createAnswer(from, offer);
    };

    const handleAnswer = async ({ from, answer }) => {
      console.log("Received answer from:", from);
      const peerConnection = peerConnections[from];
      if (
        peerConnection &&
        peerConnection.signalingState === "have-local-offer"
      ) {
        try {
          await peerConnection.setRemoteDescription(
            new RTCSessionDescription(answer)
          );
        } catch (error) {
          console.error("Error setting remote description:", error);
        }
      }
    };

    const handleIceCandidate = async ({ from, candidate }) => {
      const peerConnection = peerConnections[from];
      if (peerConnection) {
        try {
          if (candidate) {
            await peerConnection.addIceCandidate(
              new RTCIceCandidate(candidate)
            );
            console.log("Added ICE candidate from:", from);
          }
        } catch (error) {
          console.error("Error adding ICE candidate:", error);
        }
      } else {
        console.warn("Peer connection not found for ICE candidate from:", from);
      }
    };

    const handleMediaStateChange = ({
      userId: remoteUserId,
      audioOn,
      videoOn,
      screenSharing,
    }) => {
      setMediaState((prev) => ({
        ...prev,
        [remoteUserId]: { audioOn, videoOn, screenSharing },
      }));
    };

    const handleUserJoined = ({ userId: newUserId, name }) => {
      console.log("User joined:", newUserId, name);
      if (newUserId !== userId) {
        // Add timeout to ensure peer connection is created
        const timeoutId = setTimeout(async () => {
          try {
            await createOffer(newUserId);
          } catch (error) {
            console.error(
              "Failed to create offer for new user:",
              newUserId,
              error
            );
          }
        }, 300); // Reduced from 500ms for faster connection

        return () => clearTimeout(timeoutId);
      }
    };

    socket.on("offer", handleOffer);
    socket.on("answer", handleAnswer);
    socket.on("ice-candidate", handleIceCandidate);
    socket.on("media-state-change", handleMediaStateChange);
    socket.on("user-joined", handleUserJoined);

    return () => {
      socket.off("offer", handleOffer);
      socket.off("answer", handleAnswer);
      socket.off("ice-candidate", handleIceCandidate);
      socket.off("media-state-change", handleMediaStateChange);
      socket.off("user-joined", handleUserJoined);
    };
  }, [roomId, userId, createAnswer, createOffer]);

  // Cleanup peer connections on unmount
  useEffect(() => {
    return () => {
      Object.values(peerConnections).forEach((pc) => pc.close());
    };
  }, []);

  // Filter participants excluding self
  const otherParticipants = participants.filter((p) => p.id !== userId);

  return (
    <div ref={containerRef} className="w-full">
      {/* Remote Videos Container */}
      {otherParticipants.length > 0 ? (
        <div
          className={`grid gap-3 w-full ${
            otherParticipants.length === 1
              ? "grid-cols-1"
              : otherParticipants.length <= 2
              ? "grid-cols-2"
              : otherParticipants.length <= 4
              ? "grid-cols-2"
              : "grid-cols-3"
          }`}
        >
          {otherParticipants.map((participant) => {
            const stream = remoteStreams[participant.id];
            const state = mediaState[participant.id] || {};
            const status = connectionStatus[participant.id] || "connecting";

            return (
              <div
                key={participant.id}
                className="relative bg-gradient-to-b from-gray-800 to-gray-900 rounded-xl overflow-hidden aspect-video group shadow-lg hover:shadow-2xl transition border border-gray-700"
              >
                {stream ? (
                  <>
                    <video
                      autoPlay
                      playsInline
                      ref={(el) => {
                        if (el) {
                          try {
                            el.srcObject = stream;
                          } catch (e) {
                            console.warn(
                              "Failed to set remote video srcObject",
                              e
                            );
                          }
                        }
                      }}
                      className={`w-full h-full ${
                        state.videoOn ? "object-cover" : "hidden"
                      }`}
                    />
                  </>
                ) : null}

                {!state.videoOn || !stream ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-b from-gray-700 to-gray-900">
                    <div className="text-center">
                      <div className="w-16 h-16 mx-auto mb-3 bg-gradient-to-br from-gray-600 to-gray-700 rounded-full flex items-center justify-center group-hover:from-gray-500 group-hover:to-gray-600 transition shadow-lg">
                        <svg
                          className="w-8 h-8 text-white"
                          fill="currentColor"
                          viewBox="0 0 24 24"
                        >
                          <path d="M12 12c2.21 0 4-1.79 4-4s-1.79-4-4-4-4 1.79-4 4 1.79 4 4 4zm0 2c-2.67 0-8 1.34-8 4v2h16v-2c0-2.66-5.33-4-8-4z" />
                        </svg>
                      </div>
                      <p className="text-white font-bold text-lg">
                        {participant.name}
                      </p>
                      <p className="text-gray-400 text-sm mt-1">
                        {participant.role === "teacher"
                          ? "👨‍🏫 Teacher"
                          : "👨‍🎓 Student"}
                      </p>
                      {!stream && (
                        <p className="text-gray-500 text-xs mt-3 font-medium">
                          {status === "connecting"
                            ? "⏳ Connecting..."
                            : status === "connected"
                            ? "✅ Connected"
                            : `${status}`}
                        </p>
                      )}
                    </div>
                  </div>
                ) : null}

                {/* Live Indicator */}
                {stream && (
                  <div className="absolute top-3 left-3 bg-gradient-to-r from-red-500 to-red-600 text-white text-xs px-3 py-1.5 rounded-full font-bold shadow-lg flex items-center gap-1">
                    <span className="w-2 h-2 bg-white rounded-full animate-pulse"></span>
                    Live
                  </div>
                )}

                {/* Media Status Indicators */}
                <div className="absolute bottom-3 left-3 flex gap-2">
                  {state.audioOn ? (
                    <div
                      className="bg-green-500 p-2 rounded-full text-white shadow-lg hover:bg-green-600 transition"
                      title="Audio On"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path d="M12 15c1.66 0 3-1.34 3-3V6c0-1.66-1.34-3-3-3s-3 1.34-3 3v6c0 1.66 1.34 3 3 3z" />
                      </svg>
                    </div>
                  ) : (
                    <div
                      className="bg-red-500 p-2 rounded-full text-white shadow-lg hover:bg-red-600 transition"
                      title="Audio Off"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="none"
                        stroke="currentColor"
                        viewBox="0 0 24 24"
                        strokeWidth={2}
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </div>
                  )}

                  {state.videoOn ? (
                    <div
                      className="bg-blue-500 p-2 rounded-full text-white shadow-lg hover:bg-blue-600 transition"
                      title="Video On"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path d="M17 10.5V7c0 .55-.45 1-1 1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
                      </svg>
                    </div>
                  ) : (
                    <div
                      className="bg-gray-600 p-2 rounded-full text-white shadow-lg"
                      title="Video Off"
                    >
                      <svg
                        className="w-4 h-4"
                        fill="currentColor"
                        viewBox="0 0 24 24"
                      >
                        <path d="M17 10.5V7c0 .55-.45 1-1 1H4c-.55 0-1 .45-1 1v10c0 .55.45 1 1 1h12c.55 0 1-.45 1-1v-3.5l4 4v-11l-4 4z" />
                      </svg>
                    </div>
                  )}
                </div>

                {/* Screen Share Indicator */}
                {state.screenSharing && (
                  <div className="absolute top-3 right-3 bg-gradient-to-r from-purple-600 to-purple-700 text-white text-xs px-3 py-1.5 rounded-full font-bold shadow-lg">
                    🖥️ Screen
                  </div>
                )}
              </div>
            );
          })}
        </div>
      ) : (
        <div className="p-12 text-center w-full min-h-96 flex flex-col items-center justify-center">
          <svg
            className="w-16 h-16 mx-auto text-gray-400 mb-4 opacity-50 animate-pulse"
            fill="none"
            stroke="currentColor"
            viewBox="0 0 24 24"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={1.5}
              d="M17 20h5v-2a3 3 0 00-5.856-1.487M15 10a3 3 0 11-6 0 3 3 0 016 0zM15 20H9m6 0a9 9 0 11-18 0 9 9 0 0118 0z"
            />
          </svg>
          <p className="text-gray-500 text-lg font-semibold">
            ⏳ Waiting for participants...
          </p>
          <p className="text-gray-400 text-sm mt-2">
            {participants.length} user{participants.length !== 1 ? "s" : ""} in
            room (
            {otherParticipants.length > 0 ? otherParticipants.length : "0"}{" "}
            ready to call)
          </p>
        </div>
      )}
    </div>
  );
}

