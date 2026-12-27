"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import {
  Room,
  RoomEvent,
  Track,
  ConnectionState,
  DisconnectReason,
  type RemoteTrack,
  type RemoteTrackPublication,
  type Participant,
  type LocalParticipant,
} from "livekit-client";
import { Mic, MicOff, Video, VideoOff, MonitorUp, PhoneOff, Loader2, WifiOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { apiJson } from "@/lib/client/api";

export type CallEndKind = "leave" | "end";

interface Props {
  callId: string;
  token: string;
  serverUrl: string;
  video: boolean;
  onClose: (kind: CallEndKind) => void;
}

/** Full LiveKit room UI: tiles, mic/camera/screen-share, leave/end, connection state. */
export function CallRoom({ callId, token, serverUrl, video, onClose }: Props) {
  const roomRef = useRef<Room | null>(null);
  const audioHost = useRef<HTMLDivElement | null>(null);
  const [state, setState] = useState<ConnectionState>(ConnectionState.Connecting);
  const [tick, setTick] = useState(0);
  const [notice, setNotice] = useState<string | null>(null);
  const [closing, setClosing] = useState(false);
  const rerender = useCallback(() => setTick((t) => t + 1), []);

  useEffect(() => {
    const room = new Room({ adaptiveStream: true, dynacast: true });
    roomRef.current = room;
    let closedByUser = false;

    const onState = (s: ConnectionState) => setState(s);
    room.on(RoomEvent.ConnectionStateChanged, onState);
    room.on(RoomEvent.ParticipantConnected, rerender);
    room.on(RoomEvent.ParticipantDisconnected, rerender);
    room.on(RoomEvent.LocalTrackPublished, rerender);
    room.on(RoomEvent.LocalTrackUnpublished, rerender);
    room.on(RoomEvent.TrackMuted, rerender);
    room.on(RoomEvent.TrackUnmuted, rerender);
    room.on(RoomEvent.ActiveSpeakersChanged, rerender);
    room.on(RoomEvent.TrackSubscribed, (track: RemoteTrack) => {
      if (track.kind === Track.Kind.Audio && audioHost.current) {
        audioHost.current.appendChild(track.attach());
      }
      rerender();
    });
    room.on(RoomEvent.TrackUnsubscribed, (track: RemoteTrack) => {
      track.detach().forEach((el) => el.remove());
      rerender();
    });
    room.on(RoomEvent.Disconnected, (reason?: DisconnectReason) => {
      if (closedByUser) return;
      setNotice(
        reason === DisconnectReason.PARTICIPANT_REMOVED || reason === DisconnectReason.ROOM_DELETED
          ? "The call was ended."
          : "Connection lost. You have left the call; you can rejoin from the conversation.",
      );
      setState(ConnectionState.Disconnected);
    });
    room.on(RoomEvent.MediaDevicesError, (e: Error) => {
      setNotice(`Device error: ${e.message}. Check camera/microphone permissions and devices.`);
    });

    (async () => {
      try {
        await room.connect(serverUrl, token);
      } catch {
        setNotice("Could not connect to the call service. Check your network and try again.");
        return;
      }
      // Media permissions are requested separately so one denial does not block the other.
      try {
        await room.localParticipant.setMicrophoneEnabled(true);
      } catch {
        setNotice("Microphone unavailable or permission denied. You can still listen; allow the microphone in your browser to speak.");
      }
      if (video) {
        try {
          await room.localParticipant.setCameraEnabled(true);
        } catch {
          setNotice((n) => (n ? n + " " : "") + "Camera unavailable or permission denied. Joined without video.");
        }
      }
      rerender();
    })();

    return () => {
      closedByUser = true;
      room.removeAllListeners();
      room.disconnect().catch(() => undefined);
      roomRef.current = null;
    };
    // The room is created once per token; re-running would reconnect unexpectedly.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, serverUrl, video]);

  const room = roomRef.current;
  const local: LocalParticipant | undefined = room?.localParticipant;
  const remotes = room ? Array.from(room.remoteParticipants.values()) : [];
  const micOn = Boolean(local?.isMicrophoneEnabled);
  const camOn = Boolean(local?.isCameraEnabled);
  const sharing = Boolean(local?.isScreenShareEnabled);

  async function toggle(fn: () => Promise<unknown> | undefined, failMsg: string) {
    try {
      await fn();
    } catch {
      setNotice(failMsg);
    }
    rerender();
  }

  async function leave(kind: CallEndKind) {
    if (closing) return;
    setClosing(true);
    if (kind === "end") {
      const res = await apiJson(`/api/calls/${callId}/action`, { method: "POST", body: JSON.stringify({ action: "end" }) });
      if (!res.ok) setNotice(res.error);
    } else {
      await apiJson(`/api/calls/${callId}/action`, { method: "POST", body: JSON.stringify({ action: "leave" }) });
    }
    await room?.disconnect().catch(() => undefined);
    onClose(kind);
  }

  const participants: Participant[] = local ? [local, ...remotes] : remotes;

  return (
    <div className="flex h-full w-full flex-col bg-zinc-950 text-zinc-100" role="region" aria-label="Call">
      <header className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-3">
        <div className="min-w-0">
          <p className="truncate font-semibold">{video ? "Video call" : "Voice call"}</p>
          <p className="text-xs text-zinc-400" aria-live="polite">
            {state === ConnectionState.Connected
              ? `Connected · ${participants.length} in call`
              : state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting
                ? "Reconnecting…"
                : state === ConnectionState.Disconnected
                  ? "Disconnected"
                  : "Connecting…"}
          </p>
        </div>
        {state !== ConnectionState.Connected && state !== ConnectionState.Disconnected ? (
          <Loader2 className="h-5 w-5 animate-spin" aria-label="Connecting" />
        ) : null}
      </header>

      {notice ? (
        <div role="alert" className="flex items-start gap-2 bg-amber-500/20 px-4 py-2 text-sm">
          {state === ConnectionState.Disconnected ? <WifiOff className="mt-0.5 h-4 w-4 shrink-0" aria-hidden /> : null}
          <span>{notice}</span>
        </div>
      ) : null}

      <div className="grid flex-1 auto-rows-fr grid-cols-1 gap-2 overflow-auto p-2 sm:grid-cols-2 lg:grid-cols-3">
        {participants.map((p) => (
          <Tile key={p.identity + (p.isLocal ? ":l" : ":r")} participant={p} tick={tick} />
        ))}
        {participants.length === 0 && state === ConnectionState.Connected ? (
          <p className="col-span-full p-6 text-center text-sm text-zinc-400">Waiting for others to join…</p>
        ) : null}
      </div>
      <div ref={audioHost} className="hidden" aria-hidden />

      <footer className="flex flex-wrap items-center justify-center gap-2 border-t border-white/10 p-3">
        <Button
          variant="secondary"
          onClick={() => toggle(() => local?.setMicrophoneEnabled(!micOn), "Could not change the microphone. Check permissions.")}
          aria-pressed={micOn}
          disabled={state !== ConnectionState.Connected}
        >
          {micOn ? <Mic /> : <MicOff />}
          {micOn ? "Mute" : "Unmute"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => toggle(() => local?.setCameraEnabled(!camOn), "Could not change the camera. Check permissions or devices.")}
          aria-pressed={camOn}
          disabled={state !== ConnectionState.Connected}
        >
          {camOn ? <Video /> : <VideoOff />}
          {camOn ? "Camera off" : "Camera on"}
        </Button>
        <Button
          variant="secondary"
          onClick={() => toggle(() => local?.setScreenShareEnabled(!sharing), "Screen sharing was cancelled or is not supported here.")}
          aria-pressed={sharing}
          disabled={state !== ConnectionState.Connected}
        >
          <MonitorUp />
          {sharing ? "Stop sharing" : "Share screen"}
        </Button>
        <Button variant="outline" onClick={() => leave("leave")} disabled={closing}>
          <PhoneOff />
          Leave
        </Button>
        <Button variant="destructive" onClick={() => leave("end")} disabled={closing}>
          End for everyone
        </Button>
      </footer>
    </div>
  );
}

function Tile({ participant, tick }: { participant: Participant; tick: number }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pub = participant.getTrackPublication(Track.Source.Camera);
  const screen = participant.getTrackPublication(Track.Source.ScreenShare);
  const active = screen?.track ?? pub?.track;
  const hasVideo = Boolean(active && !pub?.isMuted);
  const muted = !participant.isMicrophoneEnabled;

  useEffect(() => {
    const el = videoRef.current;
    if (!el || !active) return;
    active.attach(el);
    return () => {
      active.detach(el);
    };
  }, [active, tick]);

  const name = participant.name || participant.identity || "Participant";
  return (
    <div className="relative flex aspect-video min-h-[120px] items-center justify-center overflow-hidden rounded-lg bg-zinc-800">
      {hasVideo ? (
        <video ref={videoRef} className="h-full w-full object-cover" autoPlay playsInline muted={participant.isLocal} aria-label={`${name} video`} />
      ) : (
        <div className="flex h-16 w-16 items-center justify-center rounded-full bg-zinc-700 text-xl font-semibold" aria-hidden>
          {name.slice(0, 1).toUpperCase()}
        </div>
      )}
      <div className="absolute bottom-2 left-2 flex max-w-[80%] items-center gap-1.5 rounded bg-black/60 px-2 py-1 text-xs">
        {muted ? <MicOff className="h-3 w-3" aria-label="Muted" /> : <Mic className="h-3 w-3" aria-label="Unmuted" />}
        <span className="truncate">{participant.isLocal ? `${name} (you)` : name}</span>
      </div>
    </div>
  );
}
