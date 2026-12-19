import Spinner from '../Spinner/Spinner';
import './BulkActionBar.css';

export default function BulkActionBar({ count, onDeleteClick, onMoveToFolderClick, isDeleting }) {
    if (count === 0) return null;

    return (
        <div className="bulk-action-bar">
            <div className="bulk-action-content">
                <span className="selected-count">{count} {count === 1 ? 'item' : 'items'} selected</span>
                <div className="bulk-action-buttons">
                    <button className="bulk-action-btn delete" onClick={onDeleteClick} disabled={isDeleting}>
                        {isDeleting ? <Spinner /> : 'Delete'}
                    </button>
                    <button className="bulk-action-btn move" onClick={onMoveToFolderClick} disabled={isDeleting}>
                        Move to Folder
                    </button>
                </div>
            </div>
        </div>
    );
}
