const http = require('http');
const mongoose = require('mongoose');
const { MongoMemoryServer } = require('mongodb-memory-server');
const { io: connect } = require('socket.io-client');
const createApp = require('../src/app');
const setupSocket = require('../src/socket');

// Keep tests on the supported MongoDB LTS line instead of mongodb-memory-server's moving default.
const TEST_MONGODB_VERSION = '8.0.40';

// Boots the whole server on a throw-away in-memory MongoDB and a random port
const startTestServer = async () => {
	let mongod;
	let server;
	let io;
	const sockets = [];
	let stopped = false;

	const stop = async () => {
		if (stopped) return;
		stopped = true;
		try {
			sockets.forEach((socket) => socket.close());
			if (io) await new Promise((resolve) => io.close(resolve));
			else if (server?.listening) await new Promise((resolve) => server.close(resolve));
		} finally {
			try {
				if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
			} finally {
				if (mongod) await mongod.stop();
			}
		}
	};

	let url;
	try {
		mongod = await MongoMemoryServer.create({ binary: { version: TEST_MONGODB_VERSION } });
		await mongoose.connect(mongod.getUri());
		server = http.createServer(createApp());
		io = setupSocket(server);
		await new Promise((resolve, reject) => {
			server.once('error', reject);
			server.listen(0, resolve);
		});
		url = `http://localhost:${server.address().port}`;
	} catch (error) {
		await stop().catch(() => {});
		throw error;
	}

	const api = async (method, path, { token, body } = {}) => {
		const res = await fetch(`${url}/api${path}`, {
			method,
			headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) },
			body: body ? JSON.stringify(body) : undefined,
		});
		return { status: res.status, body: await res.json() };
	};

	const register = async (name) => {
		const { body } = await api('POST', '/auth/register', { body: { name, email: `${name.toLowerCase()}@test.dev`, password: 'password123' } });
		return { token: body.token, user: body.user };
	};

	const socketFor = (token) =>
		new Promise((resolve, reject) => {
			const s = connect(url, { auth: { token }, transports: ['websocket'], reconnection: false });
			sockets.push(s);
			s.on('connect', () => resolve(s));
			s.on('connect_error', reject);
		});
	const waitFor = (socket, event, ms = 3000) =>
		new Promise((resolve, reject) => {
			const t = setTimeout(() => reject(new Error(`timed out waiting for "${event}"`)), ms);
			socket.once(event, (data) => {
				clearTimeout(t);
				resolve(data);
			});
		});

	return { url, api, register, socketFor, waitFor, stop };
};

module.exports = { startTestServer };
