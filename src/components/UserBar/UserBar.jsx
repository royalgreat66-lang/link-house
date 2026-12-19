import { useState } from 'react';
import { signOut } from 'firebase/auth';
import { auth } from '../../utils/firebase';
import { useApp } from '../../context/AppContext';
import Spinner from '../Spinner/Spinner';
import './UserBar.css';

export default function UserBar({ toggleSidebarMobile, sidebarOpen, exportJSON, openImport }) {
    const { user } = useApp();
    const [isSigningOut, setIsSigningOut] = useState(false);
    const [isExporting, setIsExporting] = useState(false);

    const handleSignOut = async () => {
        setIsSigningOut(true);
        try { 
            await signOut(auth); 
        } catch(e) {}
        window.location.reload();
    };

    const handleExport = async () => {
        setIsExporting(true);
        try {
            await exportJSON();
        } catch(e) {
            console.error('Export error:', e);
        } finally {
            setIsExporting(false);
        }
    };

    return (
        <div id="userBar">
            <button 
                className="signout-btn" 
                onClick={toggleSidebarMobile} 
                id="menuBtn"
                aria-label="Menu"
                aria-expanded={sidebarOpen}
            >
                ☰
            </button>
            <span id="userEmail">{user?.email || user?.displayName || 'Signed in'}</span>
            <div style={{ display: 'flex', gap: '10px', alignItems: 'center' }}>
                <button
                    className="export-btn"
                    onClick={openImport}
                    title="Import links and folders from Supabase"
                    style={{ padding: '6px 14px', fontSize: '0.78rem' }}
                >
                    ⬆ Import
                </button>
                <button
                    className="export-btn" 
                    onClick={handleExport} 
                    disabled={isExporting}
                    title="Export all links to JSON" 
                    style={{ marginLeft: 'auto', padding: '6px 14px', fontSize: '0.78rem' }}
                >
                    {isExporting ? <Spinner /> : '⬇ Export JSON'}
                </button>
                <button className="signout-btn" id="signOutBtn" onClick={handleSignOut} disabled={isSigningOut}>
                    {isSigningOut ? <Spinner /> : 'Sign out'}
                </button>
            </div>
        </div>
    );
}
