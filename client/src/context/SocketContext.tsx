import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from 'react';
import { io, type Socket } from 'socket.io-client';
import { SERVER_URL } from '~/lib/api';
import { useAuth } from './AuthContext';

interface SocketValue {
	socket: Socket | null;
	connected: boolean;
	/** Whether the browser currently reports a network connection */
	networkAvailable: boolean;
	/** ids of the people (that you chat with) who have the app open right now */
	onlineUsers: Set<string>;
	/** Whether the server has sent the initial online user list for this connection */
	presenceReady: boolean;
}

const SocketContext = createContext<SocketValue>({ socket: null, connected: false, networkAvailable: true, onlineUsers: new Set(), presenceReady: false });

export const SocketProvider = ({ children }: { children: ReactNode }) => {
	const { token, user } = useAuth();
	const [socket, setSocket] = useState<Socket | null>(null);
	const [connected, setConnected] = useState(false);
	const [networkAvailable, setNetworkAvailable] = useState(() => navigator.onLine);
	const [onlineUsers, setOnlineUsers] = useState<Set<string>>(new Set());
	const [presenceReady, setPresenceReady] = useState(false);

	useEffect(() => {
		const onOnline = () => setNetworkAvailable(true);
		const onOffline = () => setNetworkAvailable(false);
		window.addEventListener('online', onOnline);
		window.addEventListener('offline', onOffline);
		return () => {
			window.removeEventListener('online', onOnline);
			window.removeEventListener('offline', onOffline);
		};
	}, []);

	useEffect(() => {
		if (!token || !user) return;
		const s = io(SERVER_URL || undefined, { auth: { token }, transports: ['websocket', 'polling'] });
		s.on('connect', () => {
			setConnected(true);
			setPresenceReady(false);
		});
		s.on('disconnect', () => {
			setConnected(false);
			setPresenceReady(false);
		});
		s.on('onlineUsers', (ids: string[]) => {
			setOnlineUsers(new Set(ids));
			setPresenceReady(true);
		});
		s.on('isOnline', ({ userId, online }: { userId: string; online: boolean }) =>
			setOnlineUsers((prev) => {
				const next = new Set(prev);
				if (online) next.add(userId);
				else next.delete(userId);
				return next;
			})
		);
		setSocket(s);
		return () => {
			s.removeAllListeners();
			s.close();
			setSocket(null);
			setConnected(false);
			setOnlineUsers(new Set());
			setPresenceReady(false);
		};
	}, [token, user?._id]); // eslint-disable-line react-hooks/exhaustive-deps

	return <SocketContext.Provider value={{ socket, connected, networkAvailable, onlineUsers, presenceReady }}>{children}</SocketContext.Provider>;
};

export const useSocket = () => useContext(SocketContext);

/** Listens to a socket event for as long as the component is mounted. The handler may change on every render. */
export const useSocketEvent = <T,>(event: string, handler: (payload: T) => void) => {
	const { socket } = useSocket();
	const saved = useRef(handler);
	saved.current = handler;
	useEffect(() => {
		if (!socket) return;
		const listener = (payload: T) => saved.current(payload);
		socket.on(event, listener);
		return () => {
			socket.off(event, listener);
		};
	}, [socket, event]);
};
