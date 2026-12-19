import { useState, useEffect } from 'react';
import {
    DndContext,
    closestCenter,
    KeyboardSensor,
    PointerSensor,
    useSensor,
    useSensors,
    DragOverlay,
    defaultDropAnimationSideEffects,
} from '@dnd-kit/core';
import {
    arrayMove,
    SortableContext,
    sortableKeyboardCoordinates,
    rectSortingStrategy,
} from '@dnd-kit/sortable';
import { AppProvider, useApp } from './context/AppContext';
import { extractMetadata, normalizeTags } from './utils/helpers';
import LoadingScreen from './components/LoadingScreen/LoadingScreen';
import AuthScreen from './components/AuthScreen/AuthScreen';
import UserBar from './components/UserBar/UserBar';
import Sidebar from './components/Sidebar/Sidebar';
import Header from './components/Header/Header';
import StatsBar from './components/StatsBar/StatsBar';
import UrlInput from './components/UrlInput/UrlInput';
import Filters from './components/Filters/Filters';
import ToolCard from './components/ToolCard/ToolCard';
import ToolRow from './components/ToolRow/ToolRow';
import Modal from './components/Modal/Modal';
import BulkActionBar from './components/BulkActionBar/BulkActionBar';
import FolderPickerModal from './components/FolderPickerModal/FolderPickerModal';
import ConfirmModal from './components/ConfirmModal/ConfirmModal';
import ImportModal from './components/ImportModal/ImportModal';
import LoadError from './components/LoadError/LoadError';
import ToastContainer from './components/ToastContainer/ToastContainer';
import EmptyState from './components/EmptyState/EmptyState';
import backgroundSvg from './assets/background.svg';
import './main.css';

function AppContent() {
    const {
        user, loading, loadError, tools, currentView, currentFolderId,
        activeFilters, searchQuery, displayMode,
        setCurrentView, setCurrentFolderId,
        insertTool, updateToolInDB, deleteToolFromDB, createFolder, renameFolder, deleteFolder,
        selectMode, selectedItems, toggleSelectMode, clearSelection, toggleSelection,
        reorderMode, updateToolsOrder, incrementFolderUsage
    } = useApp();

    const [modalOpen, setModalOpen] = useState(false);
    const [modalTool, setModalTool] = useState(null);
    const [modalEditing, setModalEditing] = useState(false);
    const [sidebarOpen, setSidebarOpen] = useState(false);
    const [folderPickerOpen, setFolderPickerOpen] = useState(false);
    const [confirmDeleteOpen, setConfirmDeleteOpen] = useState(false);
    const [importOpen, setImportOpen] = useState(false);
    const [isBulkDeleting, setIsBulkDeleting] = useState(false);
    const [activeId, setActiveId] = useState(null);

    const sensors = useSensors(
        useSensor(PointerSensor, {
            activationConstraint: {
                distance: 8,
            },
        }),
        useSensor(KeyboardSensor, {
            coordinateGetter: sortableKeyboardCoordinates,
        })
    );

    const handleDragStart = (event) => {
        const { active } = event;
        setActiveId(active.id);
    };

    const handleDragEnd = async (event) => {
        const { active, over } = event;
        setActiveId(null);

        if (!over || active.id === over.id) return;

        const oldIndex = filteredTools.findIndex((t) => t.id === active.id);
        const newIndex = filteredTools.findIndex((t) => t.id === over.id);
        const reordered = arrayMove(filteredTools, oldIndex, newIndex);

        // Links hidden by a filter or search keep their places; only the visible
        // ones swap among themselves.
        const visibleIds = new Set(filteredTools.map((t) => t.id));
        let next = 0;
        await updateToolsOrder(viewTools.map((t) => visibleIds.has(t.id) ? reordered[next++] : t));
    };

    const dropAnimation = {
        sideEffects: defaultDropAnimationSideEffects({
            styles: {
                active: {
                    opacity: '0.5',
                },
            },
        }),
    };

    useEffect(() => {
        const handleKeyDown = (e) => {
            if (e.key === 'Escape') setModalOpen(false);
        };
        document.addEventListener('keydown', handleKeyDown);
        return () => document.removeEventListener('keydown', handleKeyDown);
    }, []);

    const toggleSidebarMobile = () => {
        setSidebarOpen(!sidebarOpen);
    };

    const switchView = (view, folderId = null) => {
        setCurrentView(view);
        setCurrentFolderId(folderId);
        setSidebarOpen(false);
        clearSelection();
        if (view === 'folder' && folderId) {
            incrementFolderUsage(folderId);
        }
    };

    const handleSubmit = async (url) => {
        try {
            const metadata = await extractMetadata(url);
            if (currentView === 'folder' && currentFolderId) {
                metadata.folder_id = currentFolderId;
            }
            setModalTool(metadata);
            setModalEditing(false);
            setModalOpen(true);
        } catch(err) {
            const fallback = {
                name: '',
                description: '',
                tags: ['productivity'],
                benefits: [],
                url,
                icon: '',
                source: 'Manual',
                folder_id: currentView === 'folder' ? currentFolderId : null
            };
            setModalTool(fallback);
            setModalEditing(false);
            setModalOpen(true);
        }
    };

    const doSave = async (tool) => {
        try {
            const generateId = () => Date.now().toString(36) + Math.random().toString(36).substr(2);
            const newTool = { ...tool, id: generateId(), added_at: new Date().toISOString() };
            await insertTool(newTool);
            window.showToast(`${tool.name} added to registry`, 'success');
            setModalOpen(false);
        } catch(e) {
            window.showToast(e.message || 'Save failed', 'error');
        }
    };

    const doUpdate = async (tool) => {
        try {
            await updateToolInDB(tool);
            window.showToast(`${tool.name} updated`, 'success');
            setModalOpen(false);
        } catch(e) {
            window.showToast(e.message || 'Update failed', 'error');
        }
    };

    const editTool = (id) => {
        const tool = tools.find(t => t.id === id);
        if (tool) {
            setModalTool({ ...tool, tags: normalizeTags(tool.tags) });
            setModalEditing(true);
            setModalOpen(true);
        }
    };

    const removeToolById = async (id) => {
        try {
            await deleteToolFromDB(id);
            window.showToast('Link removed', 'error');
        } catch(e) {
            window.showToast('Could not remove link', 'error');
        }
    };

    const removeFolder = async (id) => {
        await deleteFolder(id);
        if (currentView === 'folder' && currentFolderId === id) switchView('loose');
    };

    const exportJSON = () => {
        const data = tools.map(t => ({
            name: t.name,
            url: t.url,
            description: t.description,
            tags: normalizeTags(t.tags),
            benefits: t.benefits || [],
            icon: t.icon,
            source: t.source,
            folder_id: t.folder_id,
            added_at: t.added_at
        }));

        const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = `link-house-${new Date().toISOString().split('T')[0]}.json`;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(url);
        window.showToast('JSON exported successfully', 'success');
    };

    const handleBulkDelete = async () => {
        setIsBulkDeleting(true);
        try {
            const count = selectedTools.length;
            for (const tool of selectedTools) {
                await deleteToolFromDB(tool.id);
            }
            clearSelection();
            toggleSelectMode();
            setConfirmDeleteOpen(false);
            window.showToast(`${count} items deleted`, 'error');
        } catch (e) {
            window.showToast('Failed to delete items', 'error');
        } finally {
            setIsBulkDeleting(false);
        }
    };

    const handleMoveToFolder = async (folderId) => {
        try {
            const count = selectedTools.length;
            for (const tool of selectedTools) {
                await updateToolInDB({ ...tool, folder_id: folderId });
            }
            clearSelection();
            toggleSelectMode();
            window.showToast(`${count} items moved`, 'success');
        } catch (e) {
            window.showToast('Failed to move items', 'error');
        }
    };

    const getViewTools = () => {
        if (currentView === 'loose') return tools.filter(t => !t.folder_id);
        if (currentView === 'folder') return tools.filter(t => t.folder_id === currentFolderId);
        return tools;
    };

    const getFiltered = () => {
        let f = viewTools;

        // Folders have no tag buttons, so tag filters do not apply there
        if (currentView !== 'folder' && !activeFilters.includes('all')) {
            f = f.filter(t => {
                const toolTags = Array.isArray(t.tags) ? t.tags : [];
                return activeFilters.every(filter => toolTags.includes(filter));
            });
        }
        
        if (searchQuery) { 
            const q = searchQuery.toLowerCase(); 
            f = f.filter(t => 
                (t.name || '').toLowerCase().includes(q) || 
                (t.description || '').toLowerCase().includes(q) || 
                (t.benefits || []).some(b => b.toLowerCase().includes(q))
            ); 
        }
        return f;
    };

    const viewTools = getViewTools();
    const filteredTools = getFiltered();

    // Bulk actions only ever touch selected links that are on screen
    const selectedTools = filteredTools.filter(t => selectedItems.has(t.id));

    if (loading) {
        return <LoadingScreen />;
    }

    if (!user) {
        return <AuthScreen />;
    }

    if (loadError) {
        return <LoadError error={loadError} />;
    }

    return (
        <>
            <img
                src={backgroundSvg}
                alt=""
                style={{
                    position: 'fixed',
                    top: 0,
                    left: 0,
                    width: '100%',
                    height: '100%',
                    zIndex: -1,
                    objectFit: 'cover'
                }}
            />
            <div className="bg-noise"></div>
            <div className="bg-glow"></div>
            
            <UserBar 
                toggleSidebarMobile={toggleSidebarMobile} 
                sidebarOpen={sidebarOpen}
                exportJSON={exportJSON}
                openImport={() => setImportOpen(true)}
            />
            
            <div className="app-layout" id="appLayout">
                <Sidebar 
                    isOpen={sidebarOpen}
                    onClose={() => setSidebarOpen(false)}
                    switchView={switchView}
                    createFolder={createFolder}
                    renameFolder={renameFolder}
                    deleteFolder={removeFolder}
                />
                
                <main className="main-content" id="mainContent">
                    <Header />
                    <StatsBar />
                    <UrlInput handleSubmit={handleSubmit} />
                    <Filters />
                    
                    <DndContext
                        sensors={sensors}
                        collisionDetection={closestCenter}
                        onDragStart={handleDragStart}
                        onDragEnd={handleDragEnd}
                    >
                        <SortableContext
                            items={filteredTools.map((t) => t.id)}
                            strategy={rectSortingStrategy}
                            disabled={!reorderMode}
                        >
                            {displayMode === 'grid' ? (
                                <div className="tools-grid" id="toolsGrid">
                                    {filteredTools.length === 0 ? (
                                        <EmptyState />
                                    ) : (
                                        filteredTools.map(tool => (
                                            <ToolCard 
                                                key={tool.id} 
                                                tool={tool} 
                                                editTool={editTool} 
                                                removeToolById={removeToolById} 
                                                selectMode={selectMode} 
                                                selectedItems={selectedItems} 
                                                toggleSelection={toggleSelection}
                                                reorderMode={reorderMode}
                                            />
                                        ))
                                    )}
                                </div>
                            ) : (
                                <div className="tools-list" id="toolsList">
                                    {filteredTools.length === 0 ? (
                                        <EmptyState />
                                    ) : (
                                        filteredTools.map(tool => (
                                            <ToolRow 
                                                key={tool.id} 
                                                tool={tool} 
                                                editTool={editTool} 
                                                removeToolById={removeToolById} 
                                                selectMode={selectMode} 
                                                selectedItems={selectedItems} 
                                                toggleSelection={toggleSelection}
                                                reorderMode={reorderMode}
                                            />
                                        ))
                                    )}
                                </div>
                            )}
                        </SortableContext>
                        <DragOverlay dropAnimation={dropAnimation}>
                            {activeId ? (
                                displayMode === 'grid' ? (
                                    <ToolCard 
                                        tool={filteredTools.find((t) => t.id === activeId)} 
                                        isOverlay 
                                    />
                                ) : (
                                    <ToolRow 
                                        tool={filteredTools.find((t) => t.id === activeId)} 
                                        isOverlay 
                                    />
                                )
                            ) : null}
                        </DragOverlay>
                    </DndContext>
                </main>
            </div>
            
            <Modal
                isOpen={modalOpen}
                onClose={() => setModalOpen(false)}
                tool={modalTool || {}}
                isEditing={modalEditing}
                doSave={doSave}
                doUpdate={doUpdate}
            />

            <BulkActionBar
                count={selectedTools.length}
                onDeleteClick={() => setConfirmDeleteOpen(true)}
                onMoveToFolderClick={() => setFolderPickerOpen(true)}
                isDeleting={isBulkDeleting}
            />

            <FolderPickerModal
                isOpen={folderPickerOpen}
                onClose={() => setFolderPickerOpen(false)}
                onFolderSelect={handleMoveToFolder}
            />

            <ConfirmModal
                isOpen={confirmDeleteOpen}
                onClose={() => setConfirmDeleteOpen(false)}
                onConfirm={handleBulkDelete}
                title="Delete Selected Items"
                message={`Are you sure you want to delete ${selectedTools.length} selected ${selectedTools.length === 1 ? 'item' : 'items'}? This action cannot be undone.`}
                isLoading={isBulkDeleting}
            />

            {importOpen && <ImportModal onClose={() => setImportOpen(false)} />}

            <ToastContainer />
        </>
    );
}

function App() {
    return (
        <AppProvider>
            <AppContent />
        </AppProvider>
    );
}

export default App;
