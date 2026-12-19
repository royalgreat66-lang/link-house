import { createContext, useContext, useState, useEffect } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
    collection, doc, getDocsFromServer, setDoc, updateDoc, deleteDoc, writeBatch, increment
} from 'firebase/firestore';
import { auth, db } from '../utils/firebase';
import { normalizeTags } from '../utils/helpers';

const AppContext = createContext();

const byUsage = (a, b) => (b.usage_count || 0) - (a.usage_count || 0);

// Positioned links first, in order; links without a position go last, newest first
function byPosition(a, b) {
    const pa = a.position ?? Infinity;
    const pb = b.position ?? Infinity;
    if (pa !== pb) return pa < pb ? -1 : 1;
    return new Date(b.added_at) - new Date(a.added_at);
}

// Firestore limits how much one batch can hold, so write in chunks
async function commitInBatches(writes) {
    for (let i = 0; i < writes.length; i += 400) {
        const batch = writeBatch(db);
        writes.slice(i, i + 400).forEach(write => write(batch));
        await batch.commit();
    }
}

export function useApp() {
    return useContext(AppContext);
}

export function AppProvider({ children }) {
    const [user, setUser] = useState(null);
    const [tools, setTools] = useState([]);
    const [folders, setFolders] = useState([]);
    const [currentView, setCurrentView] = useState('loose');
    const [currentFolderId, setCurrentFolderId] = useState(null);
    const [activeFilters, setActiveFilters] = useState(['all']);
    const [searchQuery, setSearchQuery] = useState('');
    const [displayMode, setDisplayMode] = useState('grid');
    const [loading, setLoading] = useState(Boolean(auth));
    const [loadError, setLoadError] = useState(null);
    const [selectMode, setSelectMode] = useState(false);
    const [reorderMode, setReorderMode] = useState(false);
    const [selectedItems, setSelectedItems] = useState(new Set());

    // Where this user's data lives in Firestore
    function userCollection(name, uid = user?.uid) {
        if (!uid) throw new Error('Not signed in — please refresh the page');
        return collection(db, 'users', uid, name);
    }

    // Load everything for a user. Reads from the server so being offline is
    // reported as an error instead of looking like an empty account.
    async function loadAll(uid) {
        const [folderSnap, toolSnap] = await Promise.all([
            getDocsFromServer(userCollection('folders', uid)),
            getDocsFromServer(userCollection('tools', uid))
        ]);
        return {
            folders: folderSnap.docs
                .map(d => ({ usage_count: 0, ...d.data(), id: d.id }))
                .sort(byUsage),
            tools: toolSnap.docs
                .map(d => ({ position: null, folder_id: null, ...d.data(), id: d.id }))
                .map(t => ({ ...t, tags: normalizeTags(t.tags) }))
                .sort(byPosition)
        };
    }

    async function reload() {
        const data = await loadAll(user.uid);
        setFolders(data.folders);
        setTools(data.tools);
    }

    // Create new folder
    async function createFolder(name) {
        const ref = doc(userCollection('folders'));
        const folder = { name, usage_count: 0 };
        await setDoc(ref, folder);
        setFolders(prev => [...prev, { ...folder, id: ref.id }]);
        return { ...folder, id: ref.id };
    }

    // Rename folder
    async function renameFolder(id, newName) {
        await updateDoc(doc(userCollection('folders'), id), { name: newName });
        setFolders(prev => prev.map(f => f.id === id ? { ...f, name: newName } : f));
    }

    // Delete folder and the links inside it (links first, folder last)
    async function deleteFolder(id) {
        const inside = tools.filter(t => t.folder_id === id);
        await commitInBatches([
            ...inside.map(t => batch => batch.delete(doc(userCollection('tools'), t.id))),
            batch => batch.delete(doc(userCollection('folders'), id))
        ]);
        setFolders(prev => prev.filter(f => f.id !== id));
        setTools(prev => prev.filter(t => t.folder_id !== id));
    }

    // Increment folder usage count
    async function incrementFolderUsage(folderId) {
        if (!folders.some(f => f.id === folderId)) return;
        try {
            await updateDoc(doc(userCollection('folders'), folderId), { usage_count: increment(1) });
            setFolders(prev => prev
                .map(f => f.id === folderId ? { ...f, usage_count: (f.usage_count || 0) + 1 } : f)
                .sort(byUsage));
        } catch(e) {
            console.error('Failed to increment folder usage:', e);
        }
    }

    // Insert new tool at the top of its folder
    async function insertTool(tool) {
        const duplicate = tools.find(t =>
            t.url.trim().toLowerCase() === tool.url.trim().toLowerCase()
        );
        if (duplicate) throw new Error('This URL is already saved');

        const folderId = tool.folder_id || null;
        const { id, ...fields } = tool;
        const data = { ...fields, folder_id: folderId, position: 0 };
        const shifted = new Map(tools
            .filter(t => t.folder_id === folderId)
            .map(t => [t.id, (t.position || 0) + 1]));

        // The new link goes in first so it is never lost if a later batch fails
        await commitInBatches([
            batch => batch.set(doc(userCollection('tools'), id), data),
            ...[...shifted].map(([toolId, position]) => batch =>
                batch.update(doc(userCollection('tools'), toolId), { position }))
        ]);
        setTools(prev => [
            { ...data, id },
            ...prev.map(t => shifted.has(t.id) ? { ...t, position: shifted.get(t.id) } : t)
        ].sort(byPosition));
    }

    // Update tools order
    async function updateToolsOrder(newOrderedTools) {
        const positions = new Map(newOrderedTools.map((t, index) => [t.id, index]));

        // Optimistically update local state
        setTools(prev => prev
            .map(t => positions.has(t.id) ? { ...t, position: positions.get(t.id) } : t)
            .sort(byPosition));

        try {
            await commitInBatches([...positions].map(([id, position]) => batch =>
                batch.update(doc(userCollection('tools'), id), { position })));
        } catch (e) {
            console.error('Failed to update tools order:', e);
            window.showToast('Could not save the new order', 'error');
            await reload().catch(err => console.error('Load error:', err));
        }
    }

    // Update existing tool
    async function updateToolInDB(tool) {
        const changes = {
            name: tool.name, url: tool.url, description: tool.description,
            tags: tool.tags, benefits: tool.benefits, icon: tool.icon,
            source: tool.source, folder_id: tool.folder_id
        };
        await updateDoc(doc(userCollection('tools'), tool.id), changes);
        setTools(prev => prev.map(t => t.id === tool.id ? { ...t, ...changes } : t));
    }

    // Delete tool
    async function deleteToolFromDB(id) {
        await deleteDoc(doc(userCollection('tools'), id));
        setTools(prev => prev.filter(t => t.id !== id));
    }

    // Import links and folders. Anything already in the account is left alone,
    // so running the same import twice is safe.
    async function importData(newTools, newFolders) {
        const haveTools = new Set(tools.map(t => t.id));
        const haveFolders = new Set(folders.map(f => f.id));
        const toolsToAdd = newTools.filter(t => !haveTools.has(t.id));
        const foldersToAdd = newFolders.filter(f => !haveFolders.has(f.id));
        const knownFolders = new Set([...haveFolders, ...newFolders.map(f => f.id)]);

        const save = (name, row) => batch => {
            // eslint-disable-next-line no-unused-vars
            const { id, owner, ...data } = row;
            batch.set(doc(userCollection(name), id), data);
        };
        try {
            await commitInBatches([
                ...foldersToAdd.map(f => save('folders', f)),
                ...toolsToAdd.map(t => save('tools', {
                    ...t, folder_id: knownFolders.has(t.folder_id) ? t.folder_id : null
                }))
            ]);
        } finally {
            await reload();
        }
        return { tools: toolsToAdd.length, folders: foldersToAdd.length };
    }

    // Toggle select mode
    function toggleSelectMode() {
        setSelectMode(prev => {
            if (!prev) {
                setReorderMode(false); // Mutually exclusive
                setSelectedItems(new Set());
            } else {
                setSelectedItems(new Set());
            }
            return !prev;
        });
    }

    // Toggle reorder mode
    function toggleReorderMode() {
        setReorderMode(prev => {
            if (!prev) {
                setSelectMode(false); // Mutually exclusive
                setSelectedItems(new Set());
            }
            return !prev;
        });
    }

    // Toggle selection for a single item
    function toggleSelection(toolId) {
        setSelectedItems(prev => {
            const newSet = new Set(prev);
            if (newSet.has(toolId)) {
                newSet.delete(toolId);
            } else {
                newSet.add(toolId);
            }
            return newSet;
        });
    }

    // Clear all selections
    function clearSelection() {
        setSelectedItems(new Set());
    }

    // Follow sign-in state and load the user's data
    useEffect(() => {
        if (!auth) return;
        let latest = 0;
        const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
            const run = ++latest;
            setUser(currentUser);
            setLoadError(null);
            if (currentUser) {
                setLoading(true);
                try {
                    const data = await loadAll(currentUser.uid);
                    if (run !== latest) return;
                    setFolders(data.folders);
                    setTools(data.tools);
                } catch(e) {
                    if (run !== latest) return;
                    console.error('Load error:', e);
                    setLoadError(e);
                }
            } else {
                setFolders([]);
                setTools([]);
            }
            setLoading(false);
        });
        return () => { latest = -1; unsubscribe(); };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);

    const value = {
        user,
        tools,
        folders,
        currentView,
        setCurrentView,
        currentFolderId,
        setCurrentFolderId,
        activeFilters,
        setActiveFilters,
        searchQuery,
        setSearchQuery,
        displayMode,
        setDisplayMode,
        loading,
        loadError,
        importData,
        createFolder,
        renameFolder,
        deleteFolder,
        incrementFolderUsage,
        insertTool,
        updateToolInDB,
        deleteToolFromDB,
        selectMode,
        setSelectMode,
        reorderMode,
        setReorderMode,
        toggleReorderMode,
        updateToolsOrder,
        selectedItems,
        setSelectedItems,
        toggleSelectMode,
        toggleSelection,
        clearSelection
    };

    return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}
