/**
 * interaction.js
 * Gère les entrées utilisateurs via Pointer Events (Auto / Souris / Stylet) et les raccourcis clavier.
 */

window.ORB.interactions = {
    activePointerId: null,
    lastPenTime: 0,
    isErasing: false,
    lastTapTime: 0,
    lastTapPos: null,

    init: function () {
        const canvas = window.ORB.canvas;
        if (!canvas) return;

        canvas.style.touchAction = 'none';
        canvas.addEventListener('pointerdown', this.handleStart.bind(this));
        window.addEventListener('pointermove', this.handleMove.bind(this));
        window.addEventListener('pointerup', this.handleEnd.bind(this));
        window.addEventListener('pointercancel', this.handleEnd.bind(this));

        canvas.addEventListener('dblclick', this.handleDoubleClick.bind(this));
        canvas.addEventListener('contextmenu', (e) => {
            if (e.pointerType === 'pen' || e.pointerType === 'touch') e.preventDefault();
        });
        window.addEventListener('keydown', this.handleKeyDown.bind(this));
    },

    _isCoarsePointer: function (e) {
        if (e && e.pointerType === 'touch') return true;
        return typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches;
    },

    _isStylusLike: function (e) {
        const mode = window.ORB.appState.inputMode || 'auto';
        if (mode === 'stylus') return true;
        if (mode === 'mouse') return false;
        // Mode Auto : stylet ou tactile -> tracé continu ; souris -> clic par clic
        return e && (e.pointerType === 'pen' || e.pointerType === 'touch');
    },

    _isEraserEvent: function (e) {
        if (!e) return false;
        // Gomme du stylet (Pointer Events : button 5 ou bit 32 dans buttons)
        return e.pointerType === 'pen' && (((e.buttons & 32) === 32) || e.button === 5);
    },

    _shouldRejectPalm: function (e) {
        if (!e) return false;
        const mode = window.ORB.appState.inputMode || 'auto';
        if (e.pointerType === 'pen') {
            this.lastPenTime = Date.now();
            return false;
        }
        if (e.pointerType === 'touch') {
            // En mode stylet strict, on rejette le doigt/paume sur le terrain
            if (mode === 'stylus') return true;
            // En mode Auto, rejet paume si un stylet vient d'être utilisé (< 1.2s) ou si contact large
            if (Date.now() - this.lastPenTime < 1200) return true;
            if ((e.width && e.width > 45) || (e.height && e.height > 45)) return true;
        }
        return false;
    },

    getEventPos: function (e) {
        const canvas = window.ORB.canvas;
        const rect = canvas.getBoundingClientRect();

        const isHalf = window.ORB.playbookState && window.ORB.playbookState.courtType === 'half';
        const viewMinX = -10;
        const viewMinY = -10;
        const viewWidth = isHalf ? 170 : 300;
        const viewHeight = isHalf ? 160 : 170;

        let clientX = e.clientX;
        let clientY = e.clientY;
        if (e.touches && e.touches.length > 0) {
            clientX = e.touches[0].clientX;
            clientY = e.touches[0].clientY;
        }

        return {
            x: ((clientX - rect.left) / (rect.width || 1)) * viewWidth + viewMinX,
            y: ((clientY - rect.top) / (rect.height || 1)) * viewHeight + viewMinY
        };
    },

    _deleteElement: function (targetEl) {
        if (!targetEl) return;
        const scene = window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex];
        if (!scene) return;
        if (targetEl.type === 'player') {
            scene.elements.forEach(b => {
                if (b.type === 'ball' && b.linkedTo === targetEl.id) b.linkedTo = null;
            });
        }
        scene.elements = scene.elements.filter(el => el.id !== targetEl.id);
        if (window.ORB.appState.selectedElement && window.ORB.appState.selectedElement.id === targetEl.id) {
            window.ORB.appState.selectedElement = null;
        }
        window.ORB.commitState();
        if (window.ORB.ui) window.ORB.ui.updatePropertiesPanel();
        if (window.ORB.renderer) window.ORB.renderer.redrawCanvas();
    },

    _handleDoubleTapAt: function (logicalPos, e) {
        const appState = window.ORB.appState;
        if (appState.isDrawing) {
            if (appState.currentPath.length > 1) appState.currentPath.pop();
            this.finalizeCurrentPath();
            window.ORB.renderer.redrawCanvas();
            return true;
        }
        const clickedElement = this.getElementAtPosition(logicalPos, this._isCoarsePointer(e));
        if (clickedElement && clickedElement.type === 'player') {
            const elements = window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements;
            const linkedBall = elements.find(b => b.type === 'ball' && b.linkedTo === clickedElement.id);
            if (linkedBall) {
                linkedBall.linkedTo = null;
                linkedBall.x = clickedElement.x + 15;
                linkedBall.y = clickedElement.y;
                window.ORB.commitState();
                window.ORB.renderer.redrawCanvas();
                return true;
            }
        }
        return false;
    },

    _nextId: function () {
        if (window.ORB && window.ORB.utils && typeof window.ORB.utils.generateId === 'function') {
            return window.ORB.utils.generateId();
        }
        return (typeof crypto !== 'undefined' && crypto.randomUUID) ? crypto.randomUUID() : ('orb-' + Date.now() + '-' + Math.random().toString(36).slice(2));
    },

    // --- DÉBUT DE L'ACTION ---
    handleStart: function (e) {
        if (e.button === 2) return;
        if (this._shouldRejectPalm(e)) return;

        // Ignorer un second pointeur si un geste est déjà en cours (sauf souris)
        if (this.activePointerId !== null && e.pointerId !== undefined && e.pointerId !== this.activePointerId && e.pointerType !== 'mouse') {
            return;
        }

        const appState = window.ORB.appState;
        const canvas = window.ORB.canvas;
        const logicalPos = this.getEventPos(e);
        const isCoarse = this._isCoarsePointer(e);

        if (e.pointerId !== undefined && canvas && canvas.setPointerCapture) {
            this.activePointerId = e.pointerId;
            try { canvas.setPointerCapture(e.pointerId); } catch (_) {}
        }

        // Gomme du stylet
        if (this._isEraserEvent(e)) {
            this.isErasing = true;
            appState.isMouseDown = true;
            const hit = this.getElementAtPosition(logicalPos, true);
            if (hit) this._deleteElement(hit);
            return;
        }

        // Détection double-tap pour stylet / tactile
        if (e.pointerType === 'pen' || e.pointerType === 'touch') {
            const now = Date.now();
            if (this.lastTapPos && (now - this.lastTapTime) < 350 && Math.hypot(logicalPos.x - this.lastTapPos.x, logicalPos.y - this.lastTapPos.y) < 12) {
                this.lastTapTime = 0;
                this.lastTapPos = null;
                if (this._handleDoubleTapAt(logicalPos, e)) return;
            } else {
                this.lastTapTime = now;
                this.lastTapPos = logicalPos;
            }
        }

        appState.isMouseDown = true;
        appState.startDragPos = logicalPos;
        appState.lastMousePos = logicalPos;

        const pathTools = ['arrow', 'pass', 'dribble', 'screen', 'pencil'];
        const dragTools = ['zone'];
        const singleClickTools = ['player', 'defender', 'ball', 'cone', 'hoop', 'basket'];
        const useFreehand = this._isStylusLike(e);

        if (useFreehand && pathTools.includes(appState.currentTool)) {
            this.finalizeCurrentPath();
            appState.isDrawing = true;
            appState.currentPath = [logicalPos];
            window.ORB.renderer.redrawCanvas();
            return;
        }

        if (!useFreehand && pathTools.includes(appState.currentTool)) {
            if (!appState.isDrawing) {
                appState.isDrawing = true;
                appState.currentPath = [logicalPos];
            } else {
                appState.currentPath.push(logicalPos);
            }
        } else if (dragTools.includes(appState.currentTool)) {
            appState.tempElement = {
                type: appState.currentTool,
                x: logicalPos.x, y: logicalPos.y, width: 0, height: 0, color: '#FFEB3B'
            };
        } else {
            this.finalizeCurrentPath();

            if (appState.currentTool === 'select') {
                appState.selectedScene = null;
                appState.selectedElement = this.getElementAtPosition(logicalPos, isCoarse);
                if (appState.selectedElement) {
                    appState.dragStartElementState = JSON.stringify(appState.selectedElement);
                }
            } else if (appState.currentTool === 'text') {
                appState.isMouseDown = false;
                this.activePointerId = null;
                ORBDialog.prompt('Entrez votre texte :', '', { title: 'Ajouter du texte' }).then((text) => {
                    if (text && text.trim()) {
                        window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements.push({
                            id: this._nextId(),
                            type: 'text',
                            x: logicalPos.x,
                            y: logicalPos.y,
                            text: text.trim(),
                            size: 14,
                            color: '#BB9243'
                        });
                        window.ORB.commitState();
                        window.ORB.ui.updatePropertiesPanel();
                        window.ORB.renderer.redrawCanvas();
                    }
                });
            } else if (singleClickTools.includes(appState.currentTool)) {
                this.addSingleElement(logicalPos);
            }
        }
        window.ORB.ui.updatePropertiesPanel();
        window.ORB.renderer.redrawCanvas();
    },

    // --- MOUVEMENT ---
    handleMove: function (e) {
        if (this.activePointerId !== null && e.pointerId !== undefined && e.pointerId !== this.activePointerId) return;
        if (this._shouldRejectPalm(e)) return;

        const appState = window.ORB.appState;

        if (this.isErasing && appState.isMouseDown) {
            const logicalPos = this.getEventPos(e);
            const hit = this.getElementAtPosition(logicalPos, true);
            if (hit) this._deleteElement(hit);
            return;
        }

        const useFreehand = this._isStylusLike(e);
        if (!appState.isMouseDown && useFreehand) return;
        if (!appState.isMouseDown && !appState.isDrawing) return;

        const logicalPos = this.getEventPos(e);
        appState.lastMousePos = logicalPos;

        if (useFreehand && appState.isDrawing && appState.isMouseDown) {
            const lastP = appState.currentPath[appState.currentPath.length - 1];
            if (lastP) {
                const dist = Math.hypot(logicalPos.x - lastP.x, logicalPos.y - lastP.y);
                if (dist > (appState.smoothingDistance || 2)) {
                    appState.currentPath.push(logicalPos);
                }
            }
        }

        if (appState.currentTool === 'select' && appState.selectedElement && appState.isMouseDown) {
            if (!appState.isDragging) {
                if (Math.hypot(logicalPos.x - appState.startDragPos.x, logicalPos.y - appState.startDragPos.y) > 3) {
                    appState.isDragging = true;
                }
            }
            if (appState.isDragging) {
                const dx = logicalPos.x - appState.startDragPos.x;
                const dy = logicalPos.y - appState.startDragPos.y;

                if (dx !== 0 || dy !== 0) {
                    if (appState.selectedElement.points) {
                        appState.selectedElement.points.forEach(p => { p.x += dx; p.y += dy; });
                    } else {
                        appState.selectedElement.x += dx;
                        appState.selectedElement.y += dy;
                    }
                    appState.startDragPos = logicalPos;
                }
            }
        }

        if (appState.tempElement && appState.tempElement.type === 'zone') {
            appState.tempElement.width = logicalPos.x - appState.tempElement.x;
            appState.tempElement.height = logicalPos.y - appState.tempElement.y;
        }

        window.ORB.renderer.redrawCanvas();
    },

    // --- FIN DE L'ACTION ---
    handleEnd: function (e) {
        if (this.activePointerId !== null && e.pointerId !== undefined && e.pointerId !== this.activePointerId) return;

        const canvas = window.ORB.canvas;
        if (e.pointerId !== undefined && canvas && canvas.releasePointerCapture) {
            try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
        }
        this.activePointerId = null;

        const appState = window.ORB.appState;
        if (this.isErasing) {
            this.isErasing = false;
            appState.isMouseDown = false;
            return;
        }

        if (!appState.isMouseDown) return;

        if (this._isStylusLike(e) && appState.isDrawing) {
            this.finalizeCurrentPath();
        }

        if (appState.tempElement && appState.tempElement.type === 'zone') {
            if (appState.tempElement.width < 0) { appState.tempElement.x += appState.tempElement.width; appState.tempElement.width *= -1; }
            if (appState.tempElement.height < 0) { appState.tempElement.y += appState.tempElement.height; appState.tempElement.height *= -1; }
            if (appState.tempElement.width > 2 && appState.tempElement.height > 2) {
                window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements.push({ id: this._nextId(), ...appState.tempElement });
                window.ORB.commitState();
            }
            appState.tempElement = null;
        }

        if (appState.isDragging) {
            if (appState.dragStartElementState && JSON.stringify(appState.selectedElement) !== appState.dragStartElementState) {
                window.ORB.commitState();
            }

            const currentPos = appState.lastMousePos;
            const isHalf = window.ORB.playbookState && window.ORB.playbookState.courtType === 'half';
            const viewWidth = isHalf ? 150 : window.ORB.CONSTANTS.LOGICAL_WIDTH;
            const viewHeight = isHalf ? 140 : window.ORB.CONSTANTS.LOGICAL_HEIGHT;

            if (currentPos.x < -30 || currentPos.x > viewWidth + 30 || currentPos.y < -30 || currentPos.y > viewHeight + 30) {
                this._deleteElement(appState.selectedElement);
            } else if (appState.selectedElement && appState.selectedElement.type === 'ball') {
                const elements = window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements;
                const playerBelow = elements.find(el => el.type === 'player' && Math.hypot(el.x - currentPos.x, el.y - currentPos.y) < 10);
                const oldLinkedTo = appState.selectedElement.linkedTo;
                appState.selectedElement.linkedTo = playerBelow ? playerBelow.id : null;
                if (oldLinkedTo !== appState.selectedElement.linkedTo) window.ORB.commitState();
            }
        }

        appState.isMouseDown = false;
        appState.isDragging = false;
        appState.dragStartElementState = null;

        window.ORB.renderer.redrawCanvas();
    },

    // --- UTILS ---
    addSingleElement: function (logicalPos) {
        const appState = window.ORB.appState;
        const newElement = { id: this._nextId(), type: appState.currentTool, x: logicalPos.x, y: logicalPos.y };

        if (appState.currentTool === 'player') {
            newElement.label = appState.playerCounter.toString();
            newElement.color = '#007BFF';
            appState.playerCounter++;
        } else if (appState.currentTool === 'defender') {
            newElement.label = appState.defenderCounter.toString();
            newElement.color = '#D32F2F';
            newElement.rotation = 0;
            appState.defenderCounter++;
            const players = window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements.filter(el => el.type === 'player');
            let closestPlayer = null;
            let minDistance = Infinity;
            players.forEach(p => {
                const dist = Math.hypot(p.x - newElement.x, p.y - newElement.y);
                if (dist < minDistance) { minDistance = dist; closestPlayer = p; }
            });
            if (closestPlayer) {
                const angle = Math.atan2(closestPlayer.y - newElement.y, closestPlayer.x - newElement.x);
                newElement.rotation = angle * 180 / Math.PI + 90;
            }
        } else if (appState.currentTool === 'ball') {
            newElement.color = '#E65100';
            const players = window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements.filter(el => el.type === 'player');
            const playerBelow = players.find(p => Math.hypot(p.x - newElement.x, p.y - newElement.y) < 10);
            if (playerBelow) newElement.linkedTo = playerBelow.id;
        } else if (appState.currentTool === 'cone') newElement.color = '#ff7f50';
        else if (appState.currentTool === 'hoop') newElement.color = '#ff0000';
        else if (appState.currentTool === 'basket') newElement.color = '#E65100';

        window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements.push(newElement);
        window.ORB.commitState();
    },

    getElementAtPosition: function (logicalPoint, isCoarse = false) {
        const elements = window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements;
        const CLICK_RADIUS = isCoarse ? 14 : 10;
        const PATH_TOLERANCE = isCoarse ? 8 : 5;
        const pathTools = ['arrow', 'pass', 'dribble', 'screen', 'pencil'];
        const selectionOrder = [['text'], ['ball'], ['player', 'defender'], ['cone', 'hoop', 'basket'], pathTools, ['zone']];

        const utils = window.ORB_UTILS || window.ORB.utils;

        for (const types of selectionOrder) {
            let candidates = [];
            for (let i = elements.length - 1; i >= 0; i--) {
                const el = elements[i];
                if (!types.includes(el.type)) continue;
                if (el.type === 'ball' && el.linkedTo) continue;

                if (el.type === 'zone') {
                    if (logicalPoint.x >= el.x && logicalPoint.x <= el.x + el.width && logicalPoint.y >= el.y && logicalPoint.y <= el.y + el.height) return el;
                } else if (pathTools.includes(el.type) && utils && utils.getDistanceToSegment) {
                    let minPathDist = Infinity;
                    for (let j = 0; j < el.points.length - 1; j++) {
                        const d = utils.getDistanceToSegment(logicalPoint, el.points[j], el.points[j + 1]);
                        if (d < minPathDist) minPathDist = d;
                    }
                    if (minPathDist <= PATH_TOLERANCE) candidates.push({ el: el, dist: minPathDist });
                } else {
                    const dist = Math.hypot(logicalPoint.x - el.x, logicalPoint.y - el.y);
                    if (dist <= CLICK_RADIUS) candidates.push({ el: el, dist: dist });
                }
            }
            if (candidates.length > 0) {
                candidates.sort((a, b) => a.dist - b.dist);
                return candidates[0].el;
            }
        }
        return null;
    },

    finalizeCurrentPath: function () {
        const appState = window.ORB.appState;
        if (appState.isDrawing && appState.currentPath.length > 1) {
            window.ORB.playbookState.scenes[window.ORB.playbookState.activeSceneIndex].elements.push({
                id: this._nextId(),
                type: appState.currentTool,
                points: appState.currentPath,
                width: 2.5,
                color: '#BB9243'
            });
            window.ORB.commitState();
        }
        appState.isDrawing = false;
        appState.currentPath = [];
    },

    handleDoubleClick: function (e) {
        e.preventDefault();
        const logicalPos = this.getEventPos(e);
        this._handleDoubleTapAt(logicalPos, e);
    },

    handleKeyDown: function (e) {
        const appState = window.ORB.appState;
        const tag = e.target.tagName ? e.target.tagName.toLowerCase() : '';
        if (tag === 'input' || tag === 'textarea' || e.target.isContentEditable) return;

        if (e.ctrlKey || e.metaKey) {
            const k = e.key.toLowerCase();
            if (k === 'z' && e.shiftKey) { e.preventDefault(); window.ORB.redo(); return; }
            if (k === 'z') { e.preventDefault(); window.ORB.undo(); return; }
            if (k === 'y') { e.preventDefault(); window.ORB.redo(); return; }
        }

        const keyLower = e.key.toLowerCase();
        const toolShortcuts = { v: 'tool-select', o: 'tool-player', x: 'tool-defender', b: 'tool-ball' };
        if (!e.ctrlKey && !e.metaKey && !e.altKey && toolShortcuts[keyLower]) {
            const toolBtn = document.getElementById(toolShortcuts[keyLower]);
            if (toolBtn) { e.preventDefault(); toolBtn.click(); return; }
        }

        if (e.key === 'Escape') {
            if (appState.isDrawing) {
                appState.isDrawing = false;
                appState.currentPath = [];
                window.ORB.renderer.redrawCanvas();
            } else if (appState.selectedElement) {
                appState.selectedElement = null;
                window.ORB.ui.updatePropertiesPanel();
                window.ORB.renderer.redrawCanvas();
            }
            return;
        }

        if (appState.selectedElement && ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.key)) {
            e.preventDefault();
            const step = e.shiftKey ? 0.5 : 2;
            const dx = e.key === 'ArrowLeft' ? -step : (e.key === 'ArrowRight' ? step : 0);
            const dy = e.key === 'ArrowUp' ? -step : (e.key === 'ArrowDown' ? step : 0);
            if (appState.selectedElement.points) {
                appState.selectedElement.points.forEach(p => { p.x += dx; p.y += dy; });
            } else {
                appState.selectedElement.x += dx;
                appState.selectedElement.y += dy;
            }
            window.ORB.commitState();
            window.ORB.renderer.redrawCanvas();
            return;
        }

        if (e.key === 'Enter' && appState.isDrawing) {
            this.finalizeCurrentPath();
            window.ORB.renderer.redrawCanvas();
        } else if ((e.key === 'Delete' || e.key === 'Backspace') && appState.selectedElement) {
            e.preventDefault();
            this._deleteElement(appState.selectedElement);
        }
    }
};
