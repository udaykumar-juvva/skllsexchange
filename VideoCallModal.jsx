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
  const [pc] = useState(() => new RTCPeerConnection(servers));
  const [callId, setCallId] = useState(activeCall.callId || "");
  const [status, setStatus] = useState("Initializing camera & mic...");
  const [micOn, setMicOn] = useState(true);
  const [camOn, setCamOn] = useState(true);
  const [copied, setCopied] = useState(false);

  const localVideoRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const localStreamRef = useRef(null);

  useEffect(() => {
    let isMounted = true;

    async function setupWebRTC() {
      try {
        const localStream = await navigator.mediaDevices.getUserMedia({
          video: true,
          audio: true,
        });
        if (!isMounted) return;

        localStreamRef.current = localStream;
        if (localVideoRef.current) localVideoRef.current.srcObject = localStream;

        localStream.getTracks().forEach((track) => {
          pc.addTrack(track, localStream);
        });

        const remoteStream = new MediaStream();
        pc.ontrack = (event) => {
          event.streams[0].getTracks().forEach((track) => {
            remoteStream.addTrack(track);
          });
          if (remoteVideoRef.current) remoteVideoRef.current.srcObject = remoteStream;
          setStatus("Connected (Encrypted P2P)");
        };

        if (activeCall.mode === "create") {
          const callDoc = doc(collection(db, "calls"));
          const offerCandidates = collection(callDoc, "offerCandidates");
          const answerCandidates = collection(callDoc, "answerCandidates");

          setCallId(callDoc.id);
          if (activeCall.onCallCreated) activeCall.onCallCreated(callDoc.id);

          pc.onicecandidate = (event) => {
            if (event.candidate) addDoc(offerCandidates, event.candidate.toJSON());
          };

          const offerDescription = await pc.createOffer();
          await pc.setLocalDescription(offerDescription);

          await setDoc(callDoc, {
            offer: { sdp: offerDescription.sdp, type: offerDescription.type },
          });
          setStatus("Waiting for peer to join...");

          onSnapshot(callDoc, (snapshot) => {
            const data = snapshot.data();
            if (!pc.currentRemoteDescription && data?.answer) {
              const answerDescription = new RTCSessionDescription(data.answer);
              pc.setRemoteDescription(answerDescription);
            }
          });

          onSnapshot(answerCandidates, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === "added") {
                pc.addIceCandidate(new RTCIceCandidate(change.doc.data()));
              }
            });
          });
        } else if (activeCall.mode === "join" && activeCall.callId) {
          const callDoc = doc(db, "calls", activeCall.callId);
          const answerCandidates = collection(callDoc, "answerCandidates");
          const offerCandidates = collection(callDoc, "offerCandidates");

          pc.onicecandidate = (event) => {
            if (event.candidate) addDoc(answerCandidates, event.candidate.toJSON());
          };

          const callData = (await getDoc(callDoc)).data();
          if (!callData?.offer) {
            setStatus("Call session expired or invalid.");
            return;
          }

          await pc.setRemoteDescription(new RTCSessionDescription(callData.offer));
          const answerDescription = await pc.createAnswer();
          await pc.setLocalDescription(answerDescription);

          await updateDoc(callDoc, {
            answer: { type: answerDescription.type, sdp: answerDescription.sdp },
          });

          onSnapshot(offerCandidates, (snapshot) => {
            snapshot.docChanges().forEach((change) => {
              if (change.type === "added") {
                pc.addIceCandidate(new RTCIceCandidate(change.doc.data()));
              }
            });
          });
        }
      } catch (err) {
        console.error("WebRTC Error:", err);
        setStatus("Camera/Microphone permission denied.");
      }
    }

    setupWebRTC();

    return () => {
      isMounted = false;
      localStreamRef.current?.getTracks().forEach((t) => t.stop());
      pc.close();
    };
  }, []);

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

  const copyRoomId = () => {
    navigator.clipboard.writeText(callId);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <div className="fixed inset-0 bg-black/90 backdrop-blur-md z-50 flex items-center justify-center p-4">
      <div className="bg-[#111827] border border-gray-800 rounded-2xl max-w-4xl w-full p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-gray-800 pb-3">
          <div>
            <h3 className="font-bold text-white text-base">
              Skill Exchange Session with {activeCall.peerName}
            </h3>
            <p className="text-xs text-emerald-400">{status}</p>
          </div>
          {callId && (
            <button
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
              {activeCall.peerName}
            </span>
          </div>
        </div>

        <div className="flex justify-center gap-4 pt-2">
          <button
            onClick={toggleMic}
            className={`p-3.5 rounded-full ${
              micOn
                ? "bg-gray-800 text-white"
                : "bg-red-600/20 text-red-400 border border-red-500/40"
            }`}
          >
            {micOn ? <Mic className="w-5 h-5" /> : <MicOff className="w-5 h-5" />}
          </button>
          <button
            onClick={toggleCam}
            className={`p-3.5 rounded-full ${
              camOn
                ? "bg-gray-800 text-white"
                : "bg-red-600/20 text-red-400 border border-red-500/40"
            }`}
          >
            {camOn ? <Video className="w-5 h-5" /> : <VideoOff className="w-5 h-5" />}
          </button>
          <button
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