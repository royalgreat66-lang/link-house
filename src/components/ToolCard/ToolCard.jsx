import { useState, useRef, useEffect, useCallback } from 'react';
import { useSortable } from '@dnd-kit/sortable';
import { CSS } from '@dnd-kit/utilities';
import { useApp } from '../../context/AppContext';
import { normalizeTags, TAG_LABELS, getTimeAgo } from '../../utils/helpers';
import Spinner from '../Spinner/Spinner';
import './ToolCard.css';

function parseHSL(hslStr) {
    const match = hslStr.match(/([\d.]+)\s*([\d.]+)%?\s*([\d.]+)%?/);
    if (!match) return { h: 40, s: 80, l: 80 };
    return { h: parseFloat(match[1]), s: parseFloat(match[2]), l: parseFloat(match[3]) };
}

function buildGlowVars(glowColor, intensity) {
    const { h, s, l } = parseHSL(glowColor);
    const base = `${h}deg ${s}% ${l}%`;
    const opacities = [100, 60, 50, 40, 30, 20, 10];
    const keys = ['', '-60', '-50', '-40', '-30', '-20', '-10'];
    const vars = {};
    for (let i = 0; i < opacities.length; i++) {
        vars[`--glow-color${keys[i]}`] = `hsl(${base} / ${Math.min(opacities[i] * intensity, 100)}%)`;
    }
    return vars;
}

const GRADIENT_POSITIONS = ['80% 55%', '69% 34%', '8% 6%', '41% 38%', '86% 85%', '82% 18%', '51% 4%'];
const GRADIENT_KEYS = ['--gradient-one', '--gradient-two', '--gradient-three', '--gradient-four', '--gradient-five', '--gradient-six', '--gradient-seven'];
const COLOR_MAP = [0, 1, 2, 0, 1, 2, 1];

function buildGradientVars(colors) {
    const vars = {};
    for (let i = 0; i < 7; i++) {
        const c = colors[Math.min(COLOR_MAP[i], colors.length - 1)];
        vars[GRADIENT_KEYS[i]] = `radial-gradient(at ${GRADIENT_POSITIONS[i]}, ${c} 0px, transparent 50%)`;
    }
    vars['--gradient-base'] = `linear-gradient(${colors[0]} 0 100%)`;
    return vars;
}

function easeOutCubic(x) { return 1 - Math.pow(1 - x, 3); }
function easeInCubic(x) { return x * x * x; }

function animateValue({ start = 0, end = 100, duration = 1000, delay = 0, ease = easeOutCubic, onUpdate, onEnd }) {
    const t0 = performance.now() + delay;
    function tick() {
        const elapsed = performance.now() - t0;
        const t = Math.min(elapsed / duration, 1);
        onUpdate(start + (end - start) * ease(t));
        if (t < 1) requestAnimationFrame(tick);
        else if (onEnd) onEnd();
    }
    setTimeout(() => requestAnimationFrame(tick), delay);
}

export default function ToolCard({ tool, editTool, removeToolById, selectMode, selectedItems, toggleSelection, reorderMode, isOverlay }) {
    const { folders, currentView } = useApp();
    const [isDeleting, setIsDeleting] = useState(false);
    const [rotateX, setRotateX] = useState(0);
    const [rotateY, setRotateY] = useState(0);
    const cardRef = useRef(null);

    const {
        attributes,
        listeners,
        setNodeRef,
        transform,
        transition,
        isDragging,
    } = useSortable({
        id: tool.id,
        disabled: !reorderMode || isOverlay,
    });

    const combinedRef = (node) => {
        setNodeRef(node);
        cardRef.current = node;
    };

    const dndStyle = {
        transform: CSS.Translate.toString(transform),
        transition,
        opacity: isDragging ? 0.3 : 1,
        cursor: reorderMode ? 'grab' : 'default',
        zIndex: isOverlay ? 1000 : 'auto',
    };

    const handleDelete = async () => {
        setIsDeleting(true);
        try {
            await removeToolById(tool.id);
        } catch (error) {
            console.error('Delete error:', error);
            setIsDeleting(false);
        }
    };

    const domain = (() => { try { return new URL(tool.url).hostname; } catch { return tool.url; } })();
    const iconUrl = tool.icon || `https://www.google.com/s2/favicons?domain=${domain}&sz=32`;
    const initial = (tool.name || '?').charAt(0).toUpperCase();
    const timeAgo = getTimeAgo(new Date(tool.added_at));
    const toolTags = normalizeTags(tool.tags);
    const folder = folders.find(f => f.id === tool.folder_id);
    const folderBadge = folder && currentView !== 'folder' ? (
        <span className="folder-badge">{folder.name}</span>
    ) : null;

    const isSelected = selectedItems && selectedItems.has(tool.id);

    const getCenterOfElement = useCallback((el) => {
        const { width, height } = el.getBoundingClientRect();
        return [width / 2, height / 2];
    }, []);

    const getEdgeProximity = useCallback((el, x, y) => {
        const [cx, cy] = getCenterOfElement(el);
        const dx = x - cx;
        const dy = y - cy;
        let kx = Infinity;
        let ky = Infinity;
        if (dx !== 0) kx = cx / Math.abs(dx);
        if (dy !== 0) ky = cy / Math.abs(dy);
        return Math.min(Math.max(1 / Math.min(kx, ky), 0), 1);
    }, [getCenterOfElement]);

    const getCursorAngle = useCallback((el, x, y) => {
        const [cx, cy] = getCenterOfElement(el);
        const dx = x - cx;
        const dy = y - cy;
        if (dx === 0 && dy === 0) return 0;
        const radians = Math.atan2(dy, dx);
        let degrees = radians * (180 / Math.PI) + 90;
        if (degrees < 0) degrees += 360;
        return degrees;
    }, [getCenterOfElement]);

    const handlePointerMove = useCallback((e) => {
        const card = cardRef.current;
        if (!card) return;

        const rect = card.getBoundingClientRect();
        const x = e.clientX - rect.left;
        const y = e.clientY - rect.top;

        const edge = getEdgeProximity(card, x, y);
        const angle = getCursorAngle(card, x, y);

        card.style.setProperty('--edge-proximity', `${(edge * 100).toFixed(3)}`);
        card.style.setProperty('--cursor-angle', `${angle.toFixed(3)}deg`);

        if (selectMode) return;

        const centerX = rect.width / 2;
        const centerY = rect.height / 2;

        const rotateYValue = ((x - centerX) / centerX) * 20;
        const rotateXValue = -((y - centerY) / centerY) * 20;

        setRotateX(rotateXValue);
        setRotateY(rotateYValue);
    }, [getEdgeProximity, getCursorAngle, selectMode]);

    const handlePointerLeave = useCallback(() => {
        setRotateX(0);
        setRotateY(0);
        if (cardRef.current) {
            cardRef.current.style.setProperty('--edge-proximity', '0');
            cardRef.current.style.setProperty('--cursor-angle', '45deg');
        }
    }, []);

    const handleCardClick = () => {
        if (selectMode) {
            toggleSelection(tool.id);
        }
    };

    useEffect(() => {
        if (cardRef.current && !selectMode && !reorderMode && !isOverlay) {
            cardRef.current.style.transform = `perspective(1000px) rotateX(${rotateX}deg) rotateY(${rotateY}deg)`;
            cardRef.current.style.transition = 'transform 0.1s ease-out';
        } else if (cardRef.current && !reorderMode) {
            cardRef.current.style.transform = '';
            cardRef.current.style.transition = '';
        }
    }, [rotateX, rotateY, selectMode, reorderMode, isOverlay]);

    useEffect(() => {
        const animated = false;
        if (!animated || !cardRef.current || reorderMode || isOverlay) return;
        const card = cardRef.current;
        const angleStart = 110;
        const angleEnd = 465;
        card.classList.add('sweep-active');
        card.style.setProperty('--cursor-angle', `${angleStart}deg`);

        animateValue({ duration: 500, onUpdate: v => card.style.setProperty('--edge-proximity', v) });
        animateValue({
            ease: easeInCubic,
            duration: 1500,
            end: 50,
            onUpdate: v => {
                card.style.setProperty('--cursor-angle', `${(angleEnd - angleStart) * (v / 100) + angleStart}deg`);
            },
        });
        animateValue({
            ease: easeOutCubic,
            delay: 1500,
            duration: 2250,
            start: 50,
            end: 100,
            onUpdate: v => {
                card.style.setProperty('--cursor-angle', `${(angleEnd - angleStart) * (v / 100) + angleStart}deg`);
            },
        });
        animateValue({
            ease: easeInCubic,
            delay: 2500,
            duration: 1500,
            start: 100,
            end: 0,
            onUpdate: v => card.style.setProperty('--edge-proximity', v),
            onEnd: () => card.classList.remove('sweep-active'),
        });
    }, []);

    const glowVars = buildGlowVars('40 80 80', reorderMode || isOverlay ? 0 : 1.0);

    return (
        <article
            ref={combinedRef}
            className={`tool-card entering ${isSelected ? 'selected' : ''} ${selectMode && !isSelected ? 'dimmed' : ''} ${isOverlay ? 'is-overlay' : ''} ${isDragging ? 'is-dragging' : ''}`}
            data-tool-id={tool.id}
            onClick={handleCardClick}
            onPointerMove={handlePointerMove}
            onPointerLeave={handlePointerLeave}
            {...attributes}
            {...listeners}
            style={{
                '--edge-sensitivity': 30,
                '--glow-padding': '40px',
                '--cone-spread': 25,
                '--fill-opacity': 0.5,
                ...glowVars,
                ...buildGradientVars(['#c084fc', '#f472b6', '#38bdf8']),
                ...dndStyle,
            }}
        >
            <span className="edge-light" aria-hidden="true" />
            <div className="card-header">
                <div className={`tool-icon ${!tool.icon ? 'fallback' : ''}`}>
                    {tool.icon ? (
                        <img 
                            src={iconUrl} 
                            alt={tool.name} 
                            onError={(e) => {
                                e.target.style.display = 'none';
                                e.target.parentElement.classList.add('fallback');
                                e.target.parentElement.textContent = initial;
                            }}
                        />
                    ) : initial}
                </div>
                <div className="tool-meta">
                    <h3 className="tool-name" title={tool.name}>{tool.name}</h3>
                    {selectMode || reorderMode ? (
                        <span className="tool-url">{domain}</span>
                    ) : (
                        <a href={tool.url} target="_blank" rel="noopener" className="tool-url">{domain}</a>
                    )}
                </div>
                {folderBadge}
            </div>
            <p className="tool-description">{tool.description}</p>
            <div className="tool-tags">
                {toolTags.map(tag => (
                    <span key={tag} className="tag-pill">{TAG_LABELS[tag] || tag}</span>
                ))}
            </div>
            <div className="card-footer">
                <div className="tool-source">
                    <span className="source-dot"></span>
                    <span>{tool.source || 'Microlink'} · {timeAgo}</span>
                </div>
                <div className="tool-actions">
                    <button className="action-btn visit" onClick={() => window.open(tool.url, '_blank')} title="Visit" disabled={selectMode || reorderMode}>↗</button>
                    <button className="action-btn edit" onClick={() => editTool(tool.id)} title="Edit" disabled={selectMode || reorderMode}>✎</button>
                    <button className="action-btn" onClick={handleDelete} disabled={isDeleting || selectMode || reorderMode} title="Remove">
                        {isDeleting ? <Spinner /> : '✕'}
                    </button>
                </div>
            </div>
        </article>
    );
}
