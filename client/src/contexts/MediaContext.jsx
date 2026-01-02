import {
  createContext,
  useContext,
  useState,
  useRef,
  useCallback,
  useEffect,
} from "react";
import { socket } from "../socket";
import { peerConnections } from "../webrtc/peerConnections";

const MediaContext = createContext(null);

export const useMedia = () => {
  const context = useContext(MediaContext);
  if (!context) {
    throw new Error("useMedia must be used within a MediaProvider");
  }
  return context;
};

export const MediaProvider = ({ children }) => {
  const [isAudioOn, setIsAudioOn] = useState(false);
  const [isVideoOn, setIsVideoOn] = useState(false);
  const [isScreenSharing, setIsScreenSharing] = useState(false);
  
  const [localStream, setLocalStream] = useState(null);
  const [screenStream, setScreenStream] = useState(null);
  
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const videoRef = useRef(null);

  // Helper to add tracks to all existing peers
  const addTrackToPeers = (track, stream) => {
    Object.values(peerConnections).forEach((pc) => {
      try {
        const sender = pc.getSenders().find(s => s.track && s.track.kind === track.kind);
        if (sender) {
             sender.replaceTrack(track);
        } else {
            pc.addTrack(track, stream);
        }
      } catch (e) {
        console.warn("Failed to add track to peer", e);
      }
    });
  };

  // Helper to remove tracks from all peers
  const removeTrackFromPeers = (kind) => {
    Object.values(peerConnections).forEach((pc) => {
      pc.getSenders().forEach((sender) => {
        if (sender.track && sender.track.kind === kind) {
          try {
            pc.removeTrack(sender);
          } catch (e) {
            console.warn("Failed to remove sender", e);
          }
        }
      });
    });
  };

  const toggleAudio = async (roomId, userId, userName) => {
    if (!isAudioOn) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: true,
        });
        
        // Merge into existing local stream if present, or create new
        if (localStreamRef.current) {
          stream.getAudioTracks().forEach((t) => localStreamRef.current.addTrack(t));
        } else {
          setLocalStream(stream);
          localStreamRef.current = stream;
        }
        
        setIsAudioOn(true);

        socket.emit("media-state-change", {
            roomId, userId, userName,
            audioOn: true,
            videoOn: isVideoOn,
            screenSharing: isScreenSharing
        });

        // Add to peers
        const sendStream = localStreamRef.current || stream;
        stream.getAudioTracks().forEach(track => {
             addTrackToPeers(track, sendStream);
        });

      } catch (error) {
        console.error("Error accessing microphone:", error);
        alert("Failed to access microphone");
      }
    } else {
      // Stop audio
      removeTrackFromPeers("audio");
      
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((track) => track.stop());
        localStreamRef.current.removeTrack(localStreamRef.current.getAudioTracks()[0]);
        // If no video tracks left, clear stream? 
        // Better to keep the stream object if possible or manage nicely.
        // For simplicity, if no video, we can null it, but let's just stop tracks
        if (localStreamRef.current.getTracks().length === 0) {
            setLocalStream(null);
            localStreamRef.current = null;
        }
      }

      setIsAudioOn(false);

      socket.emit("media-state-change", {
        roomId, userId, userName,
        audioOn: false,
        videoOn: isVideoOn,
        screenSharing: isScreenSharing
      });
    }
  };

  const toggleVideo = async (roomId, userId, userName) => {
    if (!isVideoOn) {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
            video: { width: { ideal: 1280 }, height: { ideal: 720 } },
        });

        if (localStreamRef.current) {
          stream.getVideoTracks().forEach((t) => localStreamRef.current.addTrack(t));
        } else {
          setLocalStream(stream);
          localStreamRef.current = stream;
        }

        setIsVideoOn(true);
        
        // Update local video preview if ref exists (will be set by consumer)
        if (videoRef.current) {
            videoRef.current.srcObject = localStreamRef.current || stream;
        }

        socket.emit("media-state-change", {
            roomId, userId, userName,
            audioOn: isAudioOn,
            videoOn: true,
            screenSharing: isScreenSharing
        });

        const sendStream = localStreamRef.current || stream;
        stream.getVideoTracks().forEach(track => {
            addTrackToPeers(track, sendStream);
        });

      } catch (error) {
        console.error("Error accessing camera:", error);
        alert("Failed to access camera");
      }
    } else {
        // Stop video
        removeTrackFromPeers("video");

        if (localStreamRef.current) {
            localStreamRef.current.getVideoTracks().forEach((track) => track.stop());
            localStreamRef.current.removeTrack(localStreamRef.current.getVideoTracks()[0]);
             if (localStreamRef.current.getTracks().length === 0) {
                setLocalStream(null);
                localStreamRef.current = null;
            }
        }
        
        if (videoRef.current) {
            videoRef.current.srcObject = null;
        }

        setIsVideoOn(false);

        socket.emit("media-state-change", {
            roomId, userId, userName,
            audioOn: isAudioOn,
            videoOn: false,
            screenSharing: isScreenSharing
        });
    }
  };

  const toggleScreenShare = async (roomId, userId, userName) => {
    if (!isScreenSharing) {
        try {
            const stream = await navigator.mediaDevices.getDisplayMedia({
                video: { cursor: "always" },
                audio: false
            });

            setScreenStream(stream);
            screenStreamRef.current = stream;
            setIsScreenSharing(true);

            socket.emit("media-state-change", {
                roomId, userId, userName,
                audioOn: isAudioOn,
                videoOn: isVideoOn,
                screenSharing: true
            });

            stream.getTracks().forEach(track => {
                addTrackToPeers(track, stream);

                // Handle system stop (clicking "Stop sharing" in browser UI)
                track.onended = () => {
                   stopScreenShare(roomId, userId, userName); 
                };
            });

        } catch (error) {
            console.error("Error accessing screen:", error);
        }
    } else {
        stopScreenShare(roomId, userId, userName);
    }
  };

  const stopScreenShare = (roomId, userId, userName) => {
      // Logic split out to handle both button click and system stop
      if (screenStreamRef.current) {
          // Remove from peers
          // Screen share tracks are often added as a separate stream or just tracks.
          // By "kind", screen is video, but we need to distinguish from camera video.
          // Usually screen share adds a new track. 
          // We can remove based on track ID match from our stored screenStream.
          
          Object.values(peerConnections).forEach(pc => {
             pc.getSenders().forEach(sender => {
                 if (sender.track && screenStreamRef.current.getTracks().some(t => t.id === sender.track.id)) {
                     try { pc.removeTrack(sender); } catch(e) { console.warn(e); }
                 }
             });
          });

          screenStreamRef.current.getTracks().forEach(t => t.stop());
          setScreenStream(null);
          screenStreamRef.current = null;
      }

      setIsScreenSharing(false);
      socket.emit("media-state-change", {
        roomId, userId, userName,
        audioOn: isAudioOn,
        videoOn: isVideoOn,
        screenSharing: false
      });
  };
  
  // Cleanup on unmount
  useEffect(() => {
    return () => {
        if (localStreamRef.current) {
            localStreamRef.current.getTracks().forEach(t => t.stop());
        }
        if (screenStreamRef.current) {
            screenStreamRef.current.getTracks().forEach(t => t.stop());
        }
    };
  }, []);

  return (
    <MediaContext.Provider value={{
      isAudioOn,
      isVideoOn,
      isScreenSharing,
      localStream,
      screenStream,
      videoRef,
      toggleAudio,
      toggleVideo,
      toggleScreenShare
    }}>
      {children}
    </MediaContext.Provider>
  );
};
