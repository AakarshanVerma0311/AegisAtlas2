/**
 * SafeQuest Database Layer (Firebase Firestore Adapter)
 * 
 * To support cloud deployments, this module initializes the Firebase Admin SDK.
 * To enable local developers to run the monorepo immediately without setting up a Google Cloud
 * project or downloading keys, it automatically wraps Firestore API calls inside a
 * mock local adapter if 'firebase-service-account.json' is missing.
 */

const admin = require("firebase-admin");
const path = require("path");
const fs = require("fs");

let firestoreInstance = null;

// Resolve path for Firebase credential
const serviceAccountPath = path.join(__dirname, "firebase-service-account.json");

if (fs.existsSync(serviceAccountPath)) {
  try {
    const serviceAccount = require(serviceAccountPath);
    admin.initializeApp({
      credential: admin.credential.cert(serviceAccount)
    });
    firestoreInstance = admin.firestore();
    console.log("[Firebase] Firestore initialized. Connected to Google Cloud collections.");
  } catch (err) {
    console.warn(`[Firebase-Warning] Failed to initialize Admin SDK from credentials: ${err.message}. Initializing Mock Firestore fallback.`);
  }
} else {
  console.log("[Firebase] 'firebase-service-account.json' not found. Booting Mock Firestore Adapter.");
}

// ----------------------------------------------------------------------
// Mock Firestore implementation matching standard SDK document structures
// ----------------------------------------------------------------------

class MockDocSnapshot {
  constructor(id, data = null) {
    this.id = id;
    this._data = data;
    this.exists = data !== null;
  }
  data() {
    return this._data;
  }
}

class MockDocumentReference {
  constructor(collectionName, docId, store) {
    this.collectionName = collectionName;
    this.id = docId;
    this.store = store;
  }
  async get() {
    const data = this.store.get(this.collectionName, this.id);
    return new MockDocSnapshot(this.id, data);
  }
  async set(data) {
    this.store.set(this.collectionName, this.id, data);
    return { writeTime: Date.now() };
  }
  async update(data) {
    const current = this.store.get(this.collectionName, this.id) || {};
    this.store.set(this.collectionName, this.id, { ...current, ...data });
    return { writeTime: Date.now() };
  }
  async delete() {
    this.store.delete(this.collectionName, this.id);
    return { writeTime: Date.now() };
  }
}

class MockCollectionReference {
  constructor(collectionName, store) {
    this.collectionName = collectionName;
    this.store = store;
  }
  doc(docId) {
    // Generate random short ID if not specified
    const id = docId || Math.random().toString(36).substr(2, 9);
    return new MockDocumentReference(this.collectionName, id, this.store);
  }
  async add(data) {
    const id = Math.random().toString(36).substr(2, 9);
    const docRef = new MockDocumentReference(this.collectionName, id, this.store);
    await docRef.set({ id, ...data });
    return docRef;
  }
  async get() {
    const allDocs = this.store.getAll(this.collectionName);
    const docSnapshots = allDocs.map(d => new MockDocSnapshot(d.id, d));
    return {
      docs: docSnapshots,
      forEach(callback) {
        docSnapshots.forEach(callback);
      }
    };
  }
}

class MockFirestoreStore {
  constructor() {
    this.collections = {
      tourists: {},
      pings: {},
      checkins: {},
      alerts: {},
      missions: {}
    };
    this.seedInitialMissions();
  }

  seedInitialMissions() {
    // Populate baseline challenge records matching shared rules
    const initialMissions = [
      {
        id: "mission-1",
        title: "Morning Safeguard",
        description: "Check in at the Civic Center Plaza to secure the area.",
        xpReward: 50,
        condition: "checkin_landmark_1"
      },
      {
        id: "mission-2",
        title: "Explorer Route",
        description: "Log a safety status ping inside the Buena Vista Park caution zone.",
        xpReward: 50,
        condition: "ping_yellow_zone"
      }
    ];
    initialMissions.forEach((m) => {
      this.collections.missions[m.id] = m;
    });
  }

  get(collection, id) {
    return this.collections[collection]?.[id] || null;
  }
  set(collection, id, data) {
    if (!this.collections[collection]) this.collections[collection] = {};
    this.collections[collection][id] = data;
  }
  delete(collection, id) {
    if (this.collections[collection]) {
      delete this.collections[collection][id];
    }
  }
  getAll(collection) {
    return Object.values(this.collections[collection] || {});
  }
}

// Instantiate local storage store
const localStore = new MockFirestoreStore();

// Export firestore instance wrapper
module.exports = {
  collection(name) {
    if (firestoreInstance) {
      return firestoreInstance.collection(name);
    }
    return new MockCollectionReference(name, localStore);
  },
  
  // Custom helper to dump mock records for simple REST checks (Online Lists)
  async dumpCollection(name) {
    if (firestoreInstance) {
      const snap = await firestoreInstance.collection(name).get();
      const items = [];
      snap.forEach(doc => items.push(doc.data()));
      return items;
    }
    return localStore.getAll(name);
  }
};
