import { useState } from 'react';
import { useApp } from '../../context/AppContext';
import { readExportFile, groupByOwner } from '../../utils/importer';
import Spinner from '../Spinner/Spinner';
import './ImportModal.css';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

export default function ImportModal({ onClose }) {
    const { folders, importData } = useApp();
    const [accounts, setAccounts] = useState([]);
    const [owner, setOwner] = useState(null);
    const [error, setError] = useState('');
    const [isImporting, setIsImporting] = useState(false);

    const handleFiles = async (e) => {
        const files = Array.from(e.target.files);
        setError('');
        setAccounts([]);
        setOwner(null);
        const tables = { tools: [], folders: [], empty: [] };
        for (const file of files) {
            try {
                const { kind, rows } = readExportFile(await file.text());
                tables[kind].push(...rows);
            } catch (err) {
                setError(`${file.name}: ${err.message}`);
                return;
            }
        }
        const groups = groupByOwner(tables.tools, tables.folders);
        if (files.length && groups.length === 0) setError('No links or folders found in these files.');
        setAccounts(groups);
        if (groups.length === 1) setOwner(groups[0].owner);
    };

    const selected = accounts.find(a => a.owner === owner);
    const known = new Set([...folders, ...(selected?.folders || [])].map(f => f.id));
    const homeless = selected ? selected.tools.filter(t => t.folder_id && !known.has(t.folder_id)).length : 0;

    const handleImport = async () => {
        setIsImporting(true);
        setError('');
        try {
            const added = await importData(selected.tools, selected.folders);
            window.showToast(`Imported ${plural(added.tools, 'link')} and ${plural(added.folders, 'folder')}`, 'success');
            onClose();
        } catch (err) {
            console.error('Import failed:', err);
            setError('The import did not finish. It is safe to try again: nothing will be added twice.');
            setIsImporting(false);
        }
    };

    return (
        <div className="modal-overlay active">
            <div className="modal import-modal" role="dialog" aria-label="Import from Supabase">
                <div className="modal-header">
                    <h3>Import from Supabase</h3>
                    <p>Choose both exported files together: the tools table and the folders table.</p>
                </div>
                <div className="modal-body">
                    <input className="import-files" type="file" accept=".csv,.json" multiple onChange={handleFiles} disabled={isImporting} />

                    {accounts.length > 1 && <p style={{ marginBottom: '8px' }}>These files contain more than one account. Which one is yours?</p>}
                    {accounts.map(a => (
                        <label key={a.owner} className="import-account">
                            <input type="radio" name="owner" checked={owner === a.owner} onChange={() => setOwner(a.owner)} disabled={isImporting} />
                            <span>
                                {plural(a.tools.length, 'link')}, {plural(a.folders.length, 'folder')}
                                <br />
                                <small>{[...a.folders, ...a.tools].slice(0, 4).map(r => r.name).filter(Boolean).join(', ')}</small>
                            </span>
                        </label>
                    ))}

                    {homeless > 0 && (
                        <p className="import-warning">
                            {plural(homeless, 'link')} in a folder that is not in these files. Without the folders file, they will be put in Loose.
                        </p>
                    )}
                    {error && <p className="import-error" role="alert">{error}</p>}

                    <div className="modal-actions">
                        <button type="button" className="btn-secondary" onClick={onClose} disabled={isImporting}>Cancel</button>
                        <button type="button" className="btn-save" onClick={handleImport} disabled={!selected || isImporting}>
                            {isImporting ? <Spinner /> : 'Import'}
                        </button>
                    </div>
                </div>
            </div>
        </div>
    );
}
