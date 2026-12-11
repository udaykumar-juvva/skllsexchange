import React, { useEffect, useRef, useState } from "react";
import { db } from "./firebase";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  addDoc,
  updateDoc,
} from "firebase/firestore";
import {
  Mic,
  MicOff,
  Video,
  VideoOff,
  PhoneOff,
  Copy,
  Check,
} from "lucide-react";

const servers = {
  iceServers: [
    {
      urls: ["stun:stun1.l.google.com:19302", "stun:stun2.l.google.com:19302"],
    },
  ],
  iceCandidatePoolSize: 10,
};

export default function VideoCallModal({ activeCall, onClose }) {
  const [callId, setCallId] = useState(activeCall?.callId || "");
  const [status, setStatus] = useState("Initializing camera & mic...");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [copied, setCopied] = useState(false);

  const pcRef = useRef(null);
  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const candidateQueueRef = useRef([]);
  const hasRemoteDescRef = useRef(false);

  useEffect(() => {
    let isMounted = true;
    const unsubscribers = [];
    candidateQueueRef.current = [];
    hasRemoteDescRef.current = false;

    const flushQueuedCandidates = async (pc) => {
      while (candidateQueueRef.current.length > 0 && pc.signalingState !== "closed") {
        const candidateData = candidateQueueRef.current.shift();
        try {
          await pc.addIceCandidate(new RTCIceCandidate(candidateData));
        } catch (err) {
          console.error("Failed to add queued ICE candidate:", err);
        }
      }
    };

    const handleIncomingCandidate = async (pc, candidateData) => {
      if (!candidateData) return;
      if (!hasRemoteDescRef.current || !pc.remoteDescription) {
        candidateQueueRef.current.push(candidateData);
        return;
      }
      try {
        await pc.addIceCandidate(new RTCIceCandidate(candidateData));
      } catch (err) {
        console.error("Failed to add ICE candidate:", err);
      }
    };

    async function setupWebRTC() {
      if (!activeCall?.mode) {
        setStatus("Invalid call configuration.");
        return;
      }

      try {
        const localStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });

        if (!isMounted) {
          localStream.getTracks().forEach((track) => track.stop());
          return;
        }

        localStreamRef.current = localStream;
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = localStream;
        }

        const pc = new RTCPeerConnection(servers);
        pcRef.current = pc;

        localStream.getTracks().forEach((track) => {
          pc.addTrack(track, localStream);
        });

        const remoteStream = new MediaStream();
        if (remoteVideoRef.current) {
          remoteVideoRef.current.srcObject = remoteStream;
        }

        pc.ontrack = (event) => {
          if (!isMounted) return;
          if (event.streams && event.streams[0]) {
            event.streams[0].getTracks().forEach((track) => {
              if (!remoteStream.getTracks().some((t) => t.id === track.id)) {
                remoteStream.addTrack(track);
              }
            });
          } else if (event.track) {
            remoteStream.addTrack(event.track);
          }
          setStatus("Connected (Encrypted P2P)");
        };

        pc.onconnectionstatechange = () => {
          if (!isMounted) return;
          if (pc.connectionState === "failed" || pc.connectionState === "disconnected") {
            setStatus("Connection interrupted. Check network.");
          }
        };

        if (activeCall.mode === "create") {
          const callDoc = doc(collection(db, "calls"));
          const offerCandidates = collection(callDoc, "offerCandidates");
          const answerCandidates = collection(callDoc, "answerCandidates");

          setCallId(callDoc.id);
          activeCall.onCallCreated?.(callDoc.id);

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              addDoc(offerCandidates, event.candidate.toJSON()).catch((err) =>
                console.error("Error saving offer ICE candidate:", err)
              );
            }
          };

          const offerDescription = await pc.createOffer();
          if (!isMounted) return;
          await pc.setLocalDescription(offerDescription);
          if (!isMounted) return;

          await setDoc(callDoc, {
            offer: { sdp: offerDescription.sdp, type: offerDescription.type },
          });
          if (!isMounted) return;

          setStatus("Waiting for peer to join...");

          const unsubCall = onSnapshot(callDoc, async (snapshot) => {
            if (!isMounted) return;
            const data = snapshot.data();
            if (!pc.currentRemoteDescription && data?.answer) {
              const answerDescription = new RTCSessionDescription(data.answer);
              await pc.setRemoteDescription(answerDescription);
              hasRemoteDescRef.current = true;
              await flushQueuedCandidates(pc);
            }
          });
          unsubscribers.push(unsubCall);

          const unsubAnswers = onSnapshot(answerCandidates, (snapshot) => {
            if (!isMounted) return;
            snapshot.docChanges().forEach((change) => {
              if (change.type === "added") {
                handleIncomingCandidate(pc, change.doc.data());
              }
            });
          });
          unsubscribers.push(unsubAnswers);
        } else if (activeCall.mode === "join" && activeCall.callId) {
          const callDoc = doc(db, "calls", activeCall.callId);
          const answerCandidates = collection(callDoc, "answerCandidates");
          const offerCandidates = collection(callDoc, "offerCandidates");

          pc.onicecandidate = (event) => {
            if (event.candidate) {
              addDoc(answerCandidates, event.candidate.toJSON()).catch((err) =>
                console.error("Error saving answer ICE candidate:", err)
              );
            }
          };

          const callSnap = await getDoc(callDoc);
          if (!isMounted) return;

          const callData = callSnap.data();
          if (!callData?.offer) {
            setStatus("Call session expired or invalid.");
            return;
          }

          await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
          hasRemoteDescRef.current = true;
          await flushQueuedCandidates(pc);
          if (!isMounted) return;

          const answerDescription = await pc.createAnswer();
          if (!isMounted) return;
          await pc.setLocalDescription(answerDescription);
          if (!isMounted) return;

          await updateDoc(callDoc, {
            answer: { type: answerDescription.type, sdp: answerDescription.sdp },
          });
          if (!isMounted) return;

          setStatus("Connecting to peer...");

          const unsubOffers = onSnapshot(offerCandidates, (snapshot) => {
            if (!isMounted) return;
            snapshot.docChanges().forEach((change) => {
              if (change.type === "added") {
                handleIncomingCandidate(pc, change.doc.data());
              }
            });
          });
          unsubscribers.push(unsubOffers);
        } else {
          setStatus("Missing session ID to join call.");
        }
      } catch (err) {
        console.error("WebRTC Error:", err);
        if (!isMounted) return;
        if (err?.name === "NotAllowedError" || err?.name === "PermissionDeniedError") {
          setStatus("Camera/Microphone permission denied.");
        } else {
          setStatus("Unable to start call. Check media devices or network.");
        }
      }
    }

    setupWebRTC();

    return () => {
      isMounted = false;
      unsubscribers.forEach((unsub) => {
        try {
          unsub();
        } catch (err) {
          console.error("Unsubscribe error:", err);
        }
      });
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      localStreamRef.current = null;
      if (localVideoRef.current) localVideoRef.current.srcObject = null;
      if (remoteVideoRef.current) remoteVideoRef.current.srcObject = null;
      if (pcRef.current) {
        pcRef.current.ontrack = null;
        pcRef.current.onicecandidate = null;
        pcRef.current.onconnectionstatechange = null;
        pcRef.current.close();
        pcRef.current = null;
      }
    };
  }, [activeCall?.mode, activeCall?.callId]);

  const toggleMic = () => {
    const track = localStreamRef.current?.getAudioTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setMicOn(track.enabled);
    }
  };

  const toggleCam = () => {
    const track = localStreamRef.current?.getVideoTracks()[0];
    if (track) {
      track.enabled = !track.enabled;
      setCamOn(track.enabled);
    }
  };

  const copyRoomId = async () => {
    if (!callId) return;
    try {
      await navigator.clipboard.writeText(callId);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch (err) {
      console.error("Failed to copy session ID:", err);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="bg-[#111827] border border-gray-800 rounded-2xl max-w-4xl w-full p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 pb-3">
          <div>
            <h3 className="font-bold text-white text-base">
              Skill Exchange Session with {activeCall?.peerName || "Peer"}
            </h3>
            <p className="text-xs text-emerald-400">{status}</p>
          </div>
          {callId && (
            <button
              type="button"
              onClick={copyRoomId}
              className="text-xs bg-gray-800 hover:bg-gray-700 border border-gray-700 px-3 py-1.5 rounded-lg flex items-center gap-1.5 text-gray-200"
            >
              {copied ? (
                <Check className="w-3.5 h-3.5 text-emerald-400" />
              ) : (
                <Copy className="w-3.5 h-3.5" />
              )}
              Session ID: {callId.slice(0, 8)}...
            </button>
          )}
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="relative bg-gray-950 rounded-xl overflow-hidden aspect-video border border-gray-800">
            <video
              ref={localVideoRef}
              autoPlay
              playsInline
              muted
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-2.5 left-2.5 text-[11px] bg-black/70 px-2.5 py-1 rounded-md text-white">
              You
            </span>
          </div>

          <div className="relative bg-gray-950 rounded-xl overflow-hidden aspect-video border border-gray-800">
            <video
              ref={remoteVideoRef}
              autoPlay
              playsInline
              className="w-full h-full object-cover"
            />
            <span className="absolute bottom-2.5 left-2.5 text-[11px] bg-black/70 px-2.5 py-1 rounded-md text-white">
              {activeCall?.peerName || "Peer"}
            </span>
          </div>
        </div>

        <div className="flex justify-center gap-4 pt-2">
          <button
            type="button"
            onClick={toggleMic}
            aria-label={micOn ? "Mute microphone" : "Unmute microphone"}
            className={`p-3.5 rounded-full ${
              micOn
                ? "bg-gray-800 text-white"
                : "bg-red-600/20 text-red-400 border border-red-500/40"
            }`}
          >
            {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={toggleCam}
            aria-label={camOn ? "Turn camera off" : "Turn camera on"}
            className={`p-3.5 rounded-full ${
              camOn
                ? "bg-gray-800 text-white"
                : "bg-red-600/20 text-red-400 border border-red-500/40"
            }`}
          >
            {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>
          <button
            type="button"
            onClick={onClose}
            className="px-6 py-3 rounded-full bg-red-600 hover:bg-red-500 text-white font-semibold text-sm flex items-center gap-2"
          >
            <PhoneOff className="w-4 h-4" /> End Session
          </button>
        </div>
      </div>
    </div>
  );
}
