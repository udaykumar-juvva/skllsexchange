import React, { useEffect, useRef, useState } from "react";
import { auth, googleProvider, db } from "./firebase";
import { signInWithPopup, signOut, onAuthStateChanged } from "firebase/auth";
import {
  collection,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  addDoc,
  query,
  orderBy,
  serverTimestamp,
  updateDoc,
  increment,
} from "firebase/firestore";
import { motion, AnimatePresence } from "framer-motion";
import {
  Search,
  BadgeCheck,
  MessageSquare,
  Video,
  Send,
  LogOut,
  Award,
  Pencil,
  X,
  MapPin,
  Calendar,
  Clock,
  Navigation,
  CheckCircle2,
  ExternalLink,
  Compass,
  Users,
  Image as ImageIcon,
  Smile,
  Camera,
  Briefcase,
} from "lucide-react";
import VideoCallModal from "./VideoCallModal";

// Client-side image compressor so cover photos, avatars & chat images store cleanly in Firestore
function compressImage(file, maxWidth = 900, quality = 0.72) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        let { width, height } = img;
        if (width > maxWidth) {
          height = Math.round((height * maxWidth) / width);
          width = maxWidth;
        }
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", quality));
      };
      img.onerror = reject;
      img.src = event.target.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

function getDistanceKm(lat1, lon1, lat2, lon2) {
  if (!lat1 || !lon1 || !lat2 || !lon2) return null;
  const R = 6371;
  const dLat = ((lat2 - lat1) * Math.PI) / 180;
  const dLon = ((lon2 - lon1) * Math.PI) / 180;
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos((lat1 * Math.PI) / 180) *
      Math.cos((lat2 * Math.PI) / 180) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return Math.round(R * c * 10) / 10;
}

const STICKERS = [
  { id: "rocket", emoji: "🚀", label: "Let's Build!" },
  { id: "swap", emoji: "🤝", label: "Skill Swap" },
  { id: "fire", emoji: "🔥", label: "Awesome Work" },
  { id: "idea", emoji: "💡", label: "Great Idea" },
  { id: "calendar", emoji: "📅", label: "Let's Schedule" },
  { id: "clap", emoji: "👏", label: "Kudos!" },
  { id: "code", emoji: "💻", label: "Pair Session" },
  { id: "coffee", emoji: "☕", label: "Coffee Meetup" },
];

export default function App() {
  const [user, setUser] = useState(null);
  const [profile, setProfile] = useState(null);
  const [members, setMembers] = useState([]);
  const [bookings, setBookings] = useState([]);

  // Navigation & Filters
  const [activeTab, setActiveTab] = useState("discover"); // discover | nearby | bookings
  const [search, setSearch] = useState("");
  const [filterMutualOnly, setFilterMutualOnly] = useState(false);
  const [maxDistanceKm, setMaxDistanceKm] = useState(50);
  const [locating, setLocating] = useState(false);

  // Chat & Rich Media
  const [selectedPeer, setSelectedPeer] = useState(null);
  const [messages, setMessages] = useState([]);
  const [msgText, setMsgText] = useState("");
  const [showStickers, setShowStickers] = useState(false);
  const [uploadingChatImg, setUploadingChatImg] = useState(false);
  const [activeCall, setActiveCall] = useState(null);
  const chatFileInputRef = useRef(null);

  // Modals
  const [showEditProfile, setShowEditProfile] = useState(false);
  const [bookingPeer, setBookingPeer] = useState(null);

  // Profile Edit State (LinkedIn style)
  const [nameInput, setNameInput] = useState("");
  const [headline, setHeadline] = useState("");
  const [about, setAbout] = useState("");
  const [city, setCity] = useState("");
  const [portfolioUrl, setPortfolioUrl] = useState("");
  const [offeredStr, setOfferedStr] = useState("");
  const [wantedStr, setWantedStr] = useState("");
  const [photoPreview, setPhotoPreview] = useState("");
  const [coverPreview, setCoverPreview] = useState("");

  // Booking Form State
  const [bookDate, setBookDate] = useState("");
  const [bookTime, setBookTime] = useState("18:00");
  const [bookTopic, setBookTopic] = useState("");
  const [bookMode, setBookMode] = useState("Video Call");

  useEffect(() => {
    return onAuthStateChanged(auth, async (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        const userRef = doc(db, "users", firebaseUser.uid);
        const snap = await getDoc(userRef);
        if (!snap.exists()) {
          const defaultProfile = {
            uid: firebaseUser.uid,
            name: firebaseUser.displayName || "Community Member",
            photo: firebaseUser.photoURL || "",
            coverPhoto: "",
            headline: "Developer & Creative Collaborator",
            about: "Open to 1-on-1 skill swaps, project collaborations, and peer mentorship.",
            city: "Hyderabad, Telangana, India",
            portfolioUrl: "",
            lat: null,
            lng: null,
            offered: ["Video Editing", "React"],
            wanted: ["Machine Learning", "UI/UX Design"],
            endorsements: 1,
          };
          await setDoc(userRef, defaultProfile);
          setProfile(defaultProfile);
        } else {
          setProfile(snap.data());
        }
      } else {
        setProfile(null);
      }
    });
  }, []);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(collection(db, "users"), (snapshot) => {
      const list = snapshot.docs
        .map((d) => d.data())
        .filter((u) => u.uid !== user.uid);
      setMembers(list);
    });
  }, [user]);

  useEffect(() => {
    if (!user) return;
    return onSnapshot(collection(db, "bookings"), (snapshot) => {
      const all = snapshot.docs
        .map((d) => ({ id: d.id, ...d.data() }))
        .filter((b) => b.hostUid === user.uid || b.guestUid === user.uid);
      setBookings(all);
    });
  }, [user]);

  useEffect(() => {
    if (!user || !selectedPeer) return;
    const chatId = [user.uid, selectedPeer.uid].sort().join("_");
    const q = query(
      collection(db, "chats", chatId, "messages"),
      orderBy("createdAt", "asc")
    );
    return onSnapshot(q, (snapshot) => {
      setMessages(snapshot.docs.map((d) => ({ id: d.id, ...d.data() })));
    });
  }, [user, selectedPeer]);

  const handleLogin = () => signInWithPopup(auth, googleProvider);

  const detectLocation = () => {
    if (!navigator.geolocation) {
      alert("Geolocation is not supported by your browser.");
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude } = pos.coords;
        const updated = {
          ...profile,
          lat: latitude,
          lng: longitude,
        };
        await setDoc(doc(db, "users", user.uid), updated);
        setProfile(updated);
        setLocating(false);
        setActiveTab("nearby");
      },
      () => {
        setLocating(false);
        alert("Location permission denied. Enable location in browser settings to find nearby peers.");
      }
    );
  };

  const openProfileEditor = () => {
    setNameInput(profile.name || "");
    setHeadline(profile.headline || "");
    setAbout(profile.about || "");
    setCity(profile.city || "");
    setPortfolioUrl(profile.portfolioUrl || "");
    setOfferedStr((profile.offered || []).join(", "));
    setWantedStr((profile.wanted || []).join(", "));
    setPhotoPreview(profile.photo || "");
    setCoverPreview(profile.coverPhoto || "");
    setShowEditProfile(true);
  };

  const handleCoverUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImage(file, 1100, 0.72);
    setCoverPreview(compressed);
  };

  const handleAvatarUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const compressed = await compressImage(file, 400, 0.8);
    setPhotoPreview(compressed);
  };

  const saveProfile = async (e) => {
    e.preventDefault();
    const updated = {
      ...profile,
      name: nameInput.trim() || profile.name,
      headline,
      about,
      city,
      portfolioUrl,
      photo: photoPreview,
      coverPhoto: coverPreview,
      offered: offeredStr
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
      wanted: wantedStr
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    };
    await setDoc(doc(db, "users", user.uid), updated);
    setProfile(updated);
    setShowEditProfile(false);
  };

  const submitBooking = async (e) => {
    e.preventDefault();
    if (!bookingPeer || !bookDate || !bookTopic.trim()) return;
    await addDoc(collection(db, "bookings"), {
      hostUid: bookingPeer.uid,
      hostName: bookingPeer.name,
      hostPhoto: bookingPeer.photo || "",
      guestUid: user.uid,
      guestName: profile.name,
      guestPhoto: profile.photo || "",
      date: bookDate,
      time: bookTime,
      topic: bookTopic.trim(),
      mode: bookMode,
      status: "Pending",
      createdAt: serverTimestamp(),
    });
    setBookingPeer(null);
    setBookTopic("");
    setActiveTab("bookings");
  };

  const updateBookingStatus = async (bookingId, status) => {
    await updateDoc(doc(db, "bookings", bookingId), { status });
  };

  const sendMessage = async (e, options = {}) => {
    if (e) e.preventDefault();
    const { callInviteId = null, imageUrl = null, sticker = null } = options;
    const textToSend = callInviteId
      ? "Started a live WebRTC video session. Click to join!"
      : imageUrl || sticker
      ? ""
      : msgText.trim();

    if (!textToSend && !callInviteId && !imageUrl && !sticker) return;
    if (!selectedPeer) return;

    const chatId = [user.uid, selectedPeer.uid].sort().join("_");
    await addDoc(collection(db, "chats", chatId, "messages"), {
      senderId: user.uid,
      text: textToSend,
      callId: callInviteId,
      imageUrl,
      sticker,
      createdAt: serverTimestamp(),
    });

    if (!callInviteId && !imageUrl && !sticker) setMsgText("");
    setShowStickers(false);
  };

  const handleChatImageSelect = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadingChatImg(true);
    try {
      const compressed = await compressImage(file, 720, 0.72);
      await sendMessage(null, { imageUrl: compressed });
    } finally {
      setUploadingChatImg(false);
      e.target.value = "";
    }
  };

  const endorseMember = async (peerUid) => {
    await updateDoc(doc(db, "users", peerUid), {
      endorsements: increment(1),
    });
  };

  const calculateMatch = (peer) => {
    if (!profile) return { score: 50, isMutual: false };
    const canTeachMe = (peer.offered || []).filter((s) =>
      (profile.wanted || []).some((w) => w.toLowerCase() === s.toLowerCase())
    );
    const iCanTeach = (peer.wanted || []).filter((s) =>
      (profile.offered || []).some((o) => o.toLowerCase() === s.toLowerCase())
    );
    let score = 48;
    if (canTeachMe.length > 0 && iCanTeach.length > 0) score += 48;
    else if (canTeachMe.length > 0 || iCanTeach.length > 0) score += 26;
    return {
      score: Math.min(score, 99),
      isMutual: canTeachMe.length > 0 && iCanTeach.length > 0,
    };
  };

  // LinkedIn-style Clean Sign-In Gate
  if (!user || !profile) {
    return (
      <div className="min-h-screen flex items-center justify-center p-6 bg-black">
        <motion.div
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="li-card max-w-md w-full p-8 sm:p-10 text-center space-y-6"
        >
          <div className="w-14 h-14 rounded-xl bg-[#0a66c2] mx-auto flex items-center justify-center text-2xl font-extrabold text-white">
            SS
          </div>
          <div className="space-y-2">
            <h1 className="text-2xl font-bold text-white tracking-tight">
              Welcome to SkillSync
            </h1>
            <p className="text-sm text-[#9db3c8] leading-relaxed">
              Your professional network for verified peer-to-peer skill swaps, scheduled 1-on-1 sessions, and live video collaboration.
            </p>
          </div>
          <button
            onClick={handleLogin}
            className="w-full bg-[#71b7fb] hover:bg-[#95c9fd] text-black font-semibold py-3 rounded-full text-sm transition"
          >
            Sign in with Google
          </button>
        </motion.div>
      </div>
    );
  }

  const enrichedMembers = members
    .map((m) => ({
      ...m,
      match: calculateMatch(m),
      distanceKm: getDistanceKm(profile.lat, profile.lng, m.lat, m.lng),
    }))
    .filter((m) => {
      const matchesSearch =
        m.name.toLowerCase().includes(search.toLowerCase()) ||
        (m.city || "").toLowerCase().includes(search.toLowerCase()) ||
        (m.offered || []).some((s) => s.toLowerCase().includes(search.toLowerCase())) ||
        (m.wanted || []).some((s) => s.toLowerCase().includes(search.toLowerCase()));
      if (!matchesSearch) return false;
      if (filterMutualOnly && !m.match.isMutual) return false;
      if (activeTab === "nearby" && m.distanceKm !== null && m.distanceKm > maxDistanceKm) {
        return false;
      }
      return true;
    })
    .sort((a, b) => {
      if (activeTab === "nearby" && a.distanceKm !== null && b.distanceKm !== null) {
        return a.distanceKm - b.distanceKm;
      }
      return b.match.score - a.match.score;
    });

  const pendingCount = bookings.filter(
    (b) => b.hostUid === user.uid && b.status === "Pending"
  ).length;

  return (
    <div className="min-h-screen flex flex-col bg-black text-[#e9e9e9]">
      {/* LinkedIn-Style Top Navigation Bar */}
      <header className="sticky top-0 z-40 bg-[#1b1f23] border-b border-white/[0.12] px-4 sm:px-6">
        <div className="max-w-6xl mx-auto h-14 flex items-center justify-between gap-4">
          {/* Left: Logo + Search */}
          <div className="flex items-center gap-3 flex-1 max-w-md">
            <div className="w-9 h-9 rounded-lg bg-[#0a66c2] flex items-center justify-center font-extrabold text-white text-base shrink-0">
              SS
            </div>
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[#9db3c8] absolute left-3 top-2.5" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search skills, people, or cities"
                className="w-full bg-[#38434f]/60 hover:bg-[#38434f]/90 focus:bg-[#38434f] rounded-md pl-9 pr-3 py-1.5 text-xs text-white placeholder:text-[#9db3c8] focus:outline-none transition"
              />
            </div>
          </div>

          {/* Right: LinkedIn Top Nav Icons + Labels */}
          <nav className="flex items-center gap-1 sm:gap-5">
            {[
              { id: "discover", label: "Network", icon: Users },
              { id: "nearby", label: "Nearby", icon: Navigation },
              { id: "bookings", label: "Sessions", icon: Calendar, badge: pendingCount },
            ].map((tab) => {
              const Icon = tab.icon;
              const isActive = activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  onClick={() => setActiveTab(tab.id)}
                  className={`relative h-14 px-2.5 flex flex-col items-center justify-center gap-0.5 text-[11px] font-medium transition ${
                    isActive ? "text-white" : "text-[#9db3c8] hover:text-white"
                  }`}
                >
                  <div className="relative">
                    <Icon className="w-5 h-5" />
                    {tab.badge > 0 && (
                      <span className="absolute -top-1.5 -right-2 px-1.5 rounded-full bg-[#cb112d] text-white text-[10px] font-bold">
                        {tab.badge}
                      </span>
                    )}
                  </div>
                  <span className="hidden sm:inline">{tab.label}</span>
                  {isActive && (
                    <motion.div
                      layoutId="liNavIndicator"
                      className="absolute bottom-0 left-0 right-0 h-0.5 bg-white"
                    />
                  )}
                </button>
              );
            })}

            <div className="h-7 w-[1px] bg-white/[0.12] mx-1" />

            <button
              onClick={openProfileEditor}
              className="flex flex-col items-center justify-center gap-0.5 text-[11px] text-[#9db3c8] hover:text-white px-2"
            >
              <img
                src={profile.photo || "https://via.placeholder.com/24"}
                alt="Me"
                className="w-5 h-5 rounded-full object-cover border border-white/20"
              />
              <span className="hidden sm:inline">Me ▾</span>
            </button>

            <button
              onClick={() => signOut(auth)}
              className="p-2 text-[#9db3c8] hover:text-red-400 transition"
              title="Sign Out"
            >
              <LogOut className="w-4 h-4" />
            </button>
          </nav>
        </div>
      </header>

      {/* Main 2-Column LinkedIn Grid */}
      <main className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-6 grid grid-cols-1 lg:grid-cols-12 gap-6 flex-1">
        {/* Left Column: LinkedIn Profile Card with Cover Banner */}
        <aside className="lg:col-span-4 space-y-4">
          <div className="li-card overflow-hidden">
            {/* Cover Banner */}
            <div className="h-24 relative bg-gradient-to-r from-[#1d3557] via-[#2b4c7e] to-[#0a66c2]">
              {profile.coverPhoto && (
                <img
                  src={profile.coverPhoto}
                  alt="Cover"
                  className="w-full h-full object-cover"
                />
              )}
              <button
                onClick={openProfileEditor}
                title="Edit Cover & Profile"
                className="absolute top-2.5 right-2.5 w-8 h-8 rounded-full bg-[#1b1f23]/90 hover:bg-[#1b1f23] text-[#71b7fb] flex items-center justify-center border border-white/15 transition"
              >
                <Pencil className="w-3.5 h-3.5" />
              </button>
            </div>

            {/* Avatar & Details */}
            <div className="px-5 pb-5 -mt-11">
              <div className="relative inline-block">
                <img
                  src={profile.photo || "https://via.placeholder.com/88"}
                  alt={profile.name}
                  className="w-20 h-20 rounded-full border-4 border-[#1b1f23] object-cover bg-[#2c333a]"
                />
                <span
                  title="Open to Skill Swaps"
                  className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-[#37c871] border-2 border-[#1b1f23]"
                />
              </div>

              <div className="mt-2.5 space-y-1">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-bold text-white flex items-center gap-1.5">
                    {profile.name} <BadgeCheck className="w-4 h-4 text-[#71b7fb]" />
                  </h2>
                </div>
                <p className="text-xs text-[#e9e9e9] leading-snug">{profile.headline}</p>
                <p className="text-[11px] text-[#9db3c8] flex items-center gap-1 pt-0.5">
                  <MapPin className="w-3 h-3" /> {profile.city || "Add your city"}
                </p>

                {profile.portfolioUrl && (
                  <a
                    href={profile.portfolioUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs font-semibold text-[#71b7fb] hover:underline pt-1"
                  >
                    View Portfolio <ExternalLink className="w-3 h-3" />
                  </a>
                )}
              </div>

              {profile.about && (
                <p className="mt-3 pt-3 border-t border-white/[0.1] text-xs text-[#9db3c8] leading-relaxed">
                  {profile.about}
                </p>
              )}

              {/* Endorsements Stat Row */}
              <div className="mt-3 pt-3 border-t border-white/[0.1] flex items-center justify-between text-xs">
                <span className="text-[#9db3c8]">Peer Endorsements</span>
                <span className="font-bold text-[#71b7fb]">{profile.endorsements || 0}</span>
              </div>

              {/* Skills Section */}
              <div className="mt-3 pt-3 border-t border-white/[0.1] space-y-3">
                <div>
                  <span className="text-[11px] font-semibold text-[#9db3c8] block mb-1.5">
                    Top Skills Offered
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(profile.offered || []).map((s) => (
                      <span
                        key={s}
                        className="text-xs bg-[#38434f]/60 text-white px-2.5 py-1 rounded-full font-medium"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>

                <div>
                  <span className="text-[11px] font-semibold text-[#9db3c8] block mb-1.5">
                    Skills Seeking
                  </span>
                  <div className="flex flex-wrap gap-1.5">
                    {(profile.wanted || []).map((s) => (
                      <span
                        key={s}
                        className="text-xs border border-[#71b7fb]/40 text-[#71b7fb] px-2.5 py-1 rounded-full font-medium"
                      >
                        {s}
                      </span>
                    ))}
                  </div>
                </div>
              </div>

              {/* LinkedIn-style Action Buttons */}
              <div className="mt-4 pt-3 border-t border-white/[0.1] flex flex-col gap-2">
                <button
                  onClick={openProfileEditor}
                  className="w-full py-1.5 px-4 rounded-full bg-[#71b7fb] hover:bg-[#95c9fd] text-black font-semibold text-xs transition"
                >
                  Edit Profile & Cover
                </button>
                <button
                  onClick={detectLocation}
                  disabled={locating}
                  className="w-full py-1.5 px-4 rounded-full border border-[#71b7fb] text-[#71b7fb] hover:bg-[#71b7fb]/10 font-semibold text-xs flex items-center justify-center gap-1.5 transition"
                >
                  <Navigation className={`w-3.5 h-3.5 ${locating ? "animate-spin" : ""}`} />
                  {locating
                    ? "Updating Location..."
                    : profile.lat
                    ? "Refresh Nearby GPS"
                    : "Enable Nearby Radar"}
                </button>
              </div>
            </div>
          </div>
        </aside>

        {/* Right Column: Feed / Directory / Bookings */}
        <section className="lg:col-span-8 space-y-4">
          {(activeTab === "discover" || activeTab === "nearby") && (
            <>
              {/* Filter Bar Card */}
              <div className="li-card p-4 flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h1 className="text-sm font-bold text-white">
                    {activeTab === "nearby"
                      ? "People Near You for Skill Swaps"
                      : "People You May Want to Swap Skills With"}
                  </h1>
                  <p className="text-xs text-[#9db3c8]">
                    {activeTab === "nearby"
                      ? "Sorted by distance from your GPS location"
                      : "Based on your offered and wanted skills"}
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  {activeTab === "nearby" && (
                    <select
                      value={maxDistanceKm}
                      onChange={(e) => setMaxDistanceKm(Number(e.target.value))}
                      className="bg-[#38434f]/60 border border-white/15 rounded-full px-3 py-1.5 text-xs text-white focus:outline-none"
                    >
                      <option value={10} className="bg-[#1b1f23]">Within 10 km</option>
                      <option value={50} className="bg-[#1b1f23]">Within 50 km</option>
                      <option value={500} className="bg-[#1b1f23]">Within 500 km</option>
                    </select>
                  )}

                  <button
                    onClick={() => setFilterMutualOnly(!filterMutualOnly)}
                    className={`px-3.5 py-1.5 rounded-full text-xs font-semibold border transition ${
                      filterMutualOnly
                        ? "bg-[#37c871]/20 text-[#37c871] border-[#37c871]/50"
                        : "border-white/25 text-[#9db3c8] hover:text-white"
                    }`}
                  >
                    Mutual Swaps Only
                  </button>
                </div>
              </div>

              {enrichedMembers.length === 0 ? (
                <div className="li-card p-10 text-center space-y-2">
                  <Compass className="w-8 h-8 text-[#9db3c8] mx-auto" />
                  <p className="text-sm font-semibold text-white">No matching members found</p>
                  <p className="text-xs text-[#9db3c8]">
                    Clear your search filter or sign in with a second account in an Incognito tab to test live chat and video calls.
                  </p>
                </div>
              ) : (
                <div className="space-y-3">
                  {enrichedMembers.map((m) => (
                    <motion.div
                      key={m.uid}
                      initial={{ opacity: 0, y: 10 }}
                      animate={{ opacity: 1, y: 0 }}
                      className="li-card overflow-hidden hover:border-white/25 transition"
                    >
                      {/* Mini LinkedIn Cover Strip on Member Card */}
                      <div className="h-14 bg-gradient-to-r from-[#1d3557] to-[#2b4c7e] relative">
                        {m.coverPhoto && (
                          <img
                            src={m.coverPhoto}
                            alt=""
                            className="w-full h-full object-cover"
                          />
                        )}
                      </div>

                      <div className="px-5 pb-5 -mt-8 space-y-3.5">
                        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
                          <div className="flex items-end gap-3.5">
                            <img
                              src={m.photo || "https://via.placeholder.com/64"}
                              alt={m.name}
                              className="w-16 h-16 rounded-full border-4 border-[#1b1f23] object-cover bg-[#2c333a]"
                            />
                            <div className="pb-0.5">
                              <div className="flex items-center gap-2 flex-wrap">
                                <h3 className="font-bold text-white text-base">{m.name}</h3>
                                <span className="text-[11px] font-semibold px-2 py-0.5 rounded-full bg-[#37c871]/15 text-[#37c871]">
                                  {m.match.score}% Match {m.match.isMutual ? "• Mutual" : ""}
                                </span>
                                {m.distanceKm !== null && (
                                  <span className="text-[11px] text-[#71b7fb] font-medium flex items-center gap-0.5">
                                    • <MapPin className="w-3 h-3" /> {m.distanceKm} km
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[#e9e9e9]">{m.headline}</p>
                              <p className="text-[11px] text-[#9db3c8]">
                                {m.city ? `${m.city} • ` : ""}
                                {m.endorsements || 0} endorsements
                              </p>
                            </div>
                          </div>

                          {/* LinkedIn Pill Action Buttons */}
                          <div className="flex flex-wrap items-center gap-2">
                            <button
                              onClick={() => endorseMember(m.uid)}
                              className="px-3 py-1.5 rounded-full border border-white/25 hover:bg-white/10 text-xs font-semibold text-[#e9e9e9] flex items-center gap-1 transition"
                            >
                              <Award className="w-3.5 h-3.5 text-amber-400" /> Endorse
                            </button>

                            <button
                              onClick={() => {
                                setBookingPeer(m);
                                setBookTopic(m.offered?.[0] || "Skill Swap Session");
                              }}
                              className="px-3.5 py-1.5 rounded-full border border-[#71b7fb] text-[#71b7fb] hover:bg-[#71b7fb]/15 text-xs font-semibold flex items-center gap-1 transition"
                            >
                              <Calendar className="w-3.5 h-3.5" /> Book Date
                            </button>

                            <button
                              onClick={() => setSelectedPeer(m)}
                              className="px-4 py-1.5 rounded-full bg-[#71b7fb] hover:bg-[#95c9fd] text-black text-xs font-semibold flex items-center gap-1.5 transition"
                            >
                              <MessageSquare className="w-3.5 h-3.5" /> Message
                            </button>
                          </div>
                        </div>

                        {m.about && (
                          <p className="text-xs text-[#9db3c8] line-clamp-2">{m.about}</p>
                        )}

                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-3 border-t border-white/[0.1] text-xs">
                          <div>
                            <span className="text-[11px] font-semibold text-[#9db3c8] block mb-1.5">
                              Offers
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(m.offered || []).map((s) => (
                                <span
                                  key={s}
                                  className="px-2.5 py-1 rounded-full bg-[#38434f]/60 text-white font-medium"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>
                          <div>
                            <span className="text-[11px] font-semibold text-[#9db3c8] block mb-1.5">
                              Wants to Learn
                            </span>
                            <div className="flex flex-wrap gap-1.5">
                              {(m.wanted || []).map((s) => (
                                <span
                                  key={s}
                                  className="px-2.5 py-1 rounded-full border border-[#71b7fb]/35 text-[#71b7fb] font-medium"
                                >
                                  {s}
                                </span>
                              ))}
                            </div>
                          </div>
                        </div>
                      </div>
                    </motion.div>
                  ))}
                </div>
              )}
            </>
          )}

          {/* BOOKED SESSIONS VIEW */}
          {activeTab === "bookings" && (
            <div className="space-y-3">
              <div className="li-card p-4">
                <h1 className="text-sm font-bold text-white">Scheduled Skill Swap Dates</h1>
                <p className="text-xs text-[#9db3c8]">
                  Manage your upcoming sessions, confirm requests, or launch a live call.
                </p>
              </div>

              {bookings.length === 0 ? (
                <div className="li-card p-10 text-center space-y-2">
                  <Calendar className="w-8 h-8 text-[#9db3c8] mx-auto" />
                  <p className="text-sm font-semibold text-white">No sessions scheduled</p>
                  <p className="text-xs text-[#9db3c8]">
                    Click "Book Date" on any profile card in Network to request a 1-on-1 swap.
                  </p>
                </div>
              ) : (
                bookings.map((b) => {
                  const isHost = b.hostUid === user.uid;
                  const partnerName = isHost ? b.guestName : b.hostName;
                  return (
                    <div
                      key={b.id}
                      className="li-card p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1">
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-sm font-bold text-white">{b.topic}</span>
                          <span
                            className={`text-[11px] font-semibold px-2.5 py-0.5 rounded-full ${
                              b.status === "Confirmed"
                                ? "bg-[#37c871]/15 text-[#37c871]"
                                : "bg-amber-500/15 text-amber-300"
                            }`}
                          >
                            {b.status}
                          </span>
                        </div>
                        <p className="text-xs text-[#9db3c8]">
                          With <strong className="text-white">{partnerName}</strong> • {b.mode}
                        </p>
                        <div className="flex items-center gap-4 text-xs text-[#71b7fb] pt-1">
                          <span className="flex items-center gap-1">
                            <Calendar className="w-3.5 h-3.5" /> {b.date}
                          </span>
                          <span className="flex items-center gap-1">
                            <Clock className="w-3.5 h-3.5" /> {b.time}
                          </span>
                        </div>
                      </div>

                      <div className="flex items-center gap-2">
                        {isHost && b.status === "Pending" && (
                          <button
                            onClick={() => updateBookingStatus(b.id, "Confirmed")}
                            className="bg-[#37c871] hover:bg-[#2fb363] text-black font-bold text-xs px-4 py-1.5 rounded-full flex items-center gap-1"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Accept
                          </button>
                        )}
                        <button
                          onClick={() =>
                            setActiveCall({
                              mode: "create",
                              peerName: partnerName,
                            })
                          }
                          className="bg-[#71b7fb] hover:bg-[#95c9fd] text-black font-semibold text-xs px-4 py-1.5 rounded-full flex items-center gap-1.5"
                        >
                          <Video className="w-3.5 h-3.5" /> Join Call
                        </button>
                      </div>
                    </div>
                  );
                })
              )}
            </div>
          )}
        </section>
      </main>

      {/* LinkedIn-Style Messaging Drawer with Image Upload & Stickers */}
      <AnimatePresence>
        {selectedPeer && (
          <motion.div
            initial={{ opacity: 0, y: 30 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 30 }}
            className="fixed bottom-0 right-2 sm:right-6 w-[calc(100vw-1rem)] sm:w-[380px] bg-[#1b1f23] border border-white/20 rounded-t-xl shadow-2xl z-40 flex flex-col overflow-hidden"
          >
            {/* Chat Header */}
            <div className="px-3.5 py-2.5 bg-[#24292e] border-b border-white/[0.12] flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <img
                  src={selectedPeer.photo || "https://via.placeholder.com/32"}
                  alt={selectedPeer.name}
                  className="w-8 h-8 rounded-full object-cover"
                />
                <div>
                  <h4 className="text-xs font-bold text-white leading-tight">
                    {selectedPeer.name}
                  </h4>
                  <span className="text-[10px] text-[#37c871]">● Active on SkillSync</span>
                </div>
              </div>

              <div className="flex items-center gap-1">
                <button
                  onClick={() =>
                    setActiveCall({
                      mode: "create",
                      peerName: selectedPeer.name,
                      onCallCreated: (newCallId) =>
                        sendMessage(null, { callInviteId: newCallId }),
                    })
                  }
                  title="Start Video Call"
                  className="px-2.5 py-1 rounded-full bg-[#37c871]/20 hover:bg-[#37c871]/30 text-[#37c871] text-[11px] font-semibold flex items-center gap-1"
                >
                  <Video className="w-3.5 h-3.5" /> Video
                </button>
                <button
                  onClick={() => setSelectedPeer(null)}
                  className="p-1.5 text-[#9db3c8] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Messages Feed */}
            <div className="p-3.5 h-72 overflow-y-auto space-y-2.5 text-xs bg-[#14171a]">
              {messages.map((m) => {
                const isMe = m.senderId === user.uid;
                return (
                  <div
                    key={m.id}
                    className={`flex ${isMe ? "justify-end" : "justify-start"}`}
                  >
                    <div
                      className={`max-w-[82%] rounded-2xl overflow-hidden ${
                        m.sticker
                          ? "bg-transparent"
                          : isMe
                          ? "bg-[#0a66c2] text-white px-3.5 py-2"
                          : "bg-[#2c333a] text-[#e9e9e9] px-3.5 py-2"
                      }`}
                    >
                      {/* Sticker Message */}
                      {m.sticker && (
                        <div className="bg-[#24292e] border border-white/15 rounded-2xl px-4 py-3 text-center shadow-md">
                          <div className="text-4xl mb-1">{m.sticker.emoji}</div>
                          <div className="text-[11px] font-bold text-[#71b7fb]">
                            {m.sticker.label}
                          </div>
                        </div>
                      )}

                      {/* Image Message */}
                      {m.imageUrl && (
                        <div className="space-y-1">
                          <img
                            src={m.imageUrl}
                            alt="Shared attachment"
                            className="rounded-lg max-h-48 w-auto object-cover border border-white/10"
                          />
                        </div>
                      )}

                      {/* Text Message */}
                      {m.text && <p className="leading-relaxed">{m.text}</p>}

                      {/* Video Call Invite Button */}
                      {m.callId && (
                        <button
                          onClick={() =>
                            setActiveCall({
                              mode: "join",
                              callId: m.callId,
                              peerName: selectedPeer.name,
                            })
                          }
                          className="mt-2 w-full bg-[#37c871] hover:bg-[#2fb363] text-black font-bold py-1.5 px-3 rounded-full flex items-center justify-center gap-1.5"
                        >
                          <Video className="w-3.5 h-3.5" /> Join Video Session
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
              {uploadingChatImg && (
                <div className="text-right text-[11px] text-[#71b7fb]">
                  Sending photo...
                </div>
              )}
            </div>

            {/* Sticker Drawer */}
            <AnimatePresence>
              {showStickers && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: "auto", opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="bg-[#24292e] border-t border-white/[0.12] p-2.5 grid grid-cols-4 gap-2 overflow-hidden"
                >
                  {STICKERS.map((st) => (
                    <button
                      key={st.id}
                      type="button"
                      onClick={() => sendMessage(null, { sticker: st })}
                      className="flex flex-col items-center justify-center p-2 rounded-xl bg-[#1b1f23] hover:bg-[#38434f] border border-white/[0.08] transition"
                    >
                      <span className="text-2xl">{st.emoji}</span>
                      <span className="text-[10px] text-[#9db3c8] mt-1 truncate w-full text-center">
                        {st.label}
                      </span>
                    </button>
                  ))}
                </motion.div>
              )}
            </AnimatePresence>

            {/* Chat Input & Rich Toolbar */}
            <form
              onSubmit={(e) => sendMessage(e)}
              className="p-2.5 border-t border-white/[0.12] bg-[#1b1f23] space-y-2"
            >
              <input
                type="text"
                value={msgText}
                onChange={(e) => setMsgText(e.target.value)}
                placeholder="Write a message..."
                className="w-full bg-[#2c333a] rounded-lg px-3 py-2 text-xs text-white placeholder:text-[#9db3c8] focus:outline-none"
              />

              <div className="flex items-center justify-between">
                <div className="flex items-center gap-1">
                  <input
                    ref={chatFileInputRef}
                    type="file"
                    accept="image/*"
                    onChange={handleChatImageSelect}
                    className="hidden"
                  />
                  <button
                    type="button"
                    onClick={() => chatFileInputRef.current?.click()}
                    title="Send Image"
                    className="p-1.5 rounded-full text-[#9db3c8] hover:text-white hover:bg-white/10 transition"
                  >
                    <ImageIcon className="w-4 h-4" />
                  </button>

                  <button
                    type="button"
                    onClick={() => setShowStickers(!showStickers)}
                    title="Send Sticker"
                    className={`p-1.5 rounded-full transition ${
                      showStickers
                        ? "bg-[#71b7fb]/20 text-[#71b7fb]"
                        : "text-[#9db3c8] hover:text-white hover:bg-white/10"
                    }`}
                  >
                    <Smile className="w-4 h-4" />
                  </button>
                </div>

                <button
                  type="submit"
                  className="bg-[#71b7fb] hover:bg-[#95c9fd] text-black font-semibold text-xs px-3.5 py-1 rounded-full flex items-center gap-1 transition"
                >
                  Send <Send className="w-3 h-3" />
                </button>
              </div>
            </form>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Book Date Modal */}
      <AnimatePresence>
        {bookingPeer && (
          <div className="fixed inset-0 bg-black/75 z-50 flex items-center justify-center p-4">
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onSubmit={submitBooking}
              className="li-card max-w-md w-full p-6 space-y-4"
            >
              <div className="flex justify-between items-center border-b border-white/[0.12] pb-3">
                <h3 className="font-bold text-white text-base">
                  Schedule Session with {bookingPeer.name}
                </h3>
                <button
                  type="button"
                  onClick={() => setBookingPeer(null)}
                  className="text-[#9db3c8] hover:text-white"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              <div>
                <label className="text-xs text-[#9db3c8] block mb-1">Topic</label>
                <input
                  type="text"
                  required
                  value={bookTopic}
                  onChange={(e) => setBookTopic(e.target.value)}
                  className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-sm text-white focus:outline-none"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={bookDate}
                    onChange={(e) => setBookDate(e.target.value)}
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">Time</label>
                  <input
                    type="time"
                    required
                    value={bookTime}
                    onChange={(e) => setBookTime(e.target.value)}
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                  />
                </div>
              </div>

              <div>
                <label className="text-xs text-[#9db3c8] block mb-1">Format</label>
                <select
                  value={bookMode}
                  onChange={(e) => setBookMode(e.target.value)}
                  className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white focus:outline-none"
                >
                  <option value="Video Call">Live WebRTC Video Call</option>
                  <option value="Nearby Meetup">In-Person Coffee / Campus Meetup</option>
                </select>
              </div>

              <button
                type="submit"
                className="w-full bg-[#71b7fb] hover:bg-[#95c9fd] text-black py-2.5 rounded-full text-sm font-bold transition"
              >
                Send Session Request
              </button>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {/* LinkedIn-Style Edit Intro, Cover Image & Avatar Modal */}
      <AnimatePresence>
        {showEditProfile && (
          <div className="fixed inset-0 bg-black/80 z-50 flex items-center justify-center p-4 overflow-y-auto">
            <motion.form
              initial={{ opacity: 0, scale: 0.96 }}
              animate={{ opacity: 1, scale: 1 }}
              exit={{ opacity: 0, scale: 0.96 }}
              onSubmit={saveProfile}
              className="li-card max-w-lg w-full overflow-hidden my-8"
            >
              <div className="px-6 py-4 border-b border-white/[0.12] flex justify-between items-center">
                <h3 className="font-bold text-white text-base">Edit Intro & Profile</h3>
                <button
                  type="button"
                  onClick={() => setShowEditProfile(false)}
                  className="text-[#9db3c8] hover:text-white"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              {/* Cover Photo & Avatar Live Preview Editor */}
              <div className="relative">
                <div className="h-28 bg-gradient-to-r from-[#1d3557] to-[#0a66c2] relative">
                  {coverPreview && (
                    <img
                      src={coverPreview}
                      alt="Cover preview"
                      className="w-full h-full object-cover"
                    />
                  )}
                  <label className="absolute bottom-2.5 right-3 bg-[#1b1f23]/90 hover:bg-[#1b1f23] text-white text-xs font-semibold px-3 py-1.5 rounded-full border border-white/20 cursor-pointer flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5 text-[#71b7fb]" /> Change Cover
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleCoverUpload}
                      className="hidden"
                    />
                  </label>
                </div>

                <div className="px-6 -mt-10 flex items-end justify-between">
                  <label className="relative cursor-pointer group">
                    <img
                      src={photoPreview || "https://via.placeholder.com/80"}
                      alt="Avatar preview"
                      className="w-20 h-20 rounded-full border-4 border-[#1b1f23] object-cover bg-[#2c333a]"
                    />
                    <div className="absolute inset-0 rounded-full bg-black/50 opacity-0 group-hover:opacity-100 flex items-center justify-center transition">
                      <Camera className="w-5 h-5 text-white" />
                    </div>
                    <input
                      type="file"
                      accept="image/*"
                      onChange={handleAvatarUpload}
                      className="hidden"
                    />
                  </label>
                  <span className="text-[11px] text-[#9db3c8]">
                    Click photo or cover to upload
                  </span>
                </div>
              </div>

              <div className="p-6 space-y-3.5">
                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    value={nameInput}
                    onChange={(e) => setNameInput(e.target.value)}
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">Headline</label>
                  <input
                    type="text"
                    value={headline}
                    onChange={(e) => setHeadline(e.target.value)}
                    placeholder="e.g., Video Editor & Frontend Developer"
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">About / Bio</label>
                  <textarea
                    rows={2}
                    value={about}
                    onChange={(e) => setAbout(e.target.value)}
                    placeholder="Tell peers what you build and what you'd love to learn..."
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-xs text-[#9db3c8] block mb-1">City / Location</label>
                    <input
                      type="text"
                      value={city}
                      onChange={(e) => setCity(e.target.value)}
                      placeholder="Hyderabad, India"
                      className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
                    />
                  </div>
                  <div>
                    <label className="text-xs text-[#9db3c8] block mb-1">Portfolio URL</label>
                    <input
                      type="url"
                      value={portfolioUrl}
                      onChange={(e) => setPortfolioUrl(e.target.value)}
                      placeholder="https://..."
                      className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-xs text-white"
                    />
                  </div>
                </div>

                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">
                    Skills You Offer (comma separated)
                  </label>
                  <input
                    type="text"
                    value={offeredStr}
                    onChange={(e) => setOfferedStr(e.target.value)}
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div>
                  <label className="text-xs text-[#9db3c8] block mb-1">
                    Skills You Want (comma separated)
                  </label>
                  <input
                    type="text"
                    value={wantedStr}
                    onChange={(e) => setWantedStr(e.target.value)}
                    className="w-full bg-[#2c333a] border border-white/15 rounded-lg px-3 py-2 text-sm text-white"
                  />
                </div>

                <div className="pt-2 flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setShowEditProfile(false)}
                    className="px-4 py-2 rounded-full border border-white/25 text-xs font-semibold text-[#e9e9e9]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    className="px-5 py-2 rounded-full bg-[#71b7fb] hover:bg-[#95c9fd] text-black text-xs font-bold"
                  >
                    Save
                  </button>
                </div>
              </div>
            </motion.form>
          </div>
        )}
      </AnimatePresence>

      {activeCall && (
        <VideoCallModal
          activeCall={activeCall}
          onClose={() => setActiveCall(null)}
        />
      )}
    </div>
  );
}