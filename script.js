document.addEventListener('DOMContentLoaded', function() {
    // ==================== APP STATE ====================
    const appState = {
        canvasWidth: 1200,
        canvasHeight: 800,
        canvasBackgroundColor: '#ffffff',
        canvasTransparent: false,
        zoom: 1,
        panX: 0,
        panY: 0,
        rotation: 0,
        isPanning: false,
        panStartX: 0,
        panStartY: 0,
        currentTool: 'select',
        previousTool: 'select',
        isDrawing: false,
        startX: 0,
        startY: 0,
        lastX: 0,
        lastY: 0,
        brushSize: 5,
        brushOpacity: 100,
        brushHardness: 100,
        primaryColor: '#000000',
        secondaryColor: '#ffffff',
        shapeFill: '#000000',
        shapeStroke: '#000000',
        strokeWidth: 2,
        noFill: false,
        fontFamily: 'Arial',
        fontSize: 24,
        textColor: '#000000',
        textBold: false,
        textItalic: false,
        textUnderline: false,
        textAlign: 'left',
        showGrid: true,
        showGuides: true,
        snapToGrid: true,
        snapToGuides: true,
        gridSize: 20,
        gridColor: '#e0e0e0',
        snapTolerance: 5,
        guides: [],
        layers: [],
        currentLayerIndex: 0,
        layerCounter: 0,
        history: [],
        historyIndex: -1,
        maxHistory: 50,
        selectedObjects: [],
        templates: [],
        selectedTemplate: null,
        projectName: 'Untitled',
        projectPath: null,
        textInputPosition: { x: 0, y: 0 }
    };

    const canvas = document.getElementById('drawing-canvas');
    const ctx = canvas.getContext('2d');
    const canvasContainer = document.getElementById('canvas-container');
    const canvasWrapper = document.getElementById('canvas-wrapper');
    let shapePreview = null;

    function applyViewTransform() {
        if (canvasWrapper) {
            canvasWrapper.style.transform = `translate(${appState.panX}px, ${appState.panY}px) scale(${appState.zoom})`;
            canvasWrapper.style.transformOrigin = 'center center';
        }
        updateZoomDisplay();
    }

    function resizeCanvas() {
        canvas.width = appState.canvasWidth;
        canvas.height = appState.canvasHeight;
        updateCanvasTransform();
        document.getElementById('canvas-size').textContent = `${appState.canvasWidth} x ${appState.canvasHeight}`;
        applyViewTransform();
    }

    function updateCanvasTransform() {
        ctx.setTransform(1, 0, 0, 1, 0, 0);
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        if (!appState.canvasTransparent) {
            ctx.fillStyle = appState.canvasBackgroundColor;
            ctx.fillRect(0, 0, canvas.width, canvas.height);
        }
        if (appState.showGrid) drawGrid();
        if (appState.showGuides) drawGuides();
        renderAllLayers();
        drawSelection();
        if (shapePreview) {
            ctx.save();
            renderObject(shapePreview, ctx, true);
            ctx.restore();
        }
    }

    function drawGrid() {
        ctx.save();
        ctx.strokeStyle = appState.gridColor;
        ctx.lineWidth = 0.5;
        ctx.globalAlpha = 0.5;
        for (let x = 0; x <= canvas.width; x += appState.gridSize) {
            ctx.beginPath();
            ctx.moveTo(x, 0);
            ctx.lineTo(x, canvas.height);
            ctx.stroke();
        }
        for (let y = 0; y <= canvas.height; y += appState.gridSize) {
            ctx.beginPath();
            ctx.moveTo(0, y);
            ctx.lineTo(canvas.width, y);
            ctx.stroke();
        }
        ctx.restore();
    }

    function drawGuides() {
        ctx.save();
        ctx.strokeStyle = '#ff4081';
        ctx.lineWidth = 1;
        ctx.setLineDash([5, 5]);
        appState.guides.forEach(guide => {
            ctx.beginPath();
            if (guide.type === 'horizontal') {
                ctx.moveTo(0, guide.position);
                ctx.lineTo(canvas.width, guide.position);
            } else {
                ctx.moveTo(guide.position, 0);
                ctx.lineTo(guide.position, canvas.height);
            }
            ctx.stroke();
        });
        ctx.restore();
    }

    function drawSelection() {
        if (appState.selectedObjects.length === 0) return;
        ctx.save();
        ctx.strokeStyle = '#6200ea';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        appState.selectedObjects.forEach(obj => {
            const bounds = getObjectBounds(obj);
            ctx.strokeRect(bounds.x - 5, bounds.y - 5, bounds.width + 10, bounds.height + 10);
        });
        ctx.restore();
    }

    function getObjectBounds(obj) {
        switch (obj.type) {
            case 'rectangle':
                return { x: Math.min(obj.x, obj.x + obj.width), y: Math.min(obj.y, obj.y + obj.height), width: Math.abs(obj.width), height: Math.abs(obj.height) };
            case 'circle':
                return { x: obj.x - obj.radius, y: obj.y - obj.radius, width: obj.radius * 2, height: obj.radius * 2 };
            case 'line':
            case 'arrow':
                return { x: Math.min(obj.x1, obj.x2) - 5, y: Math.min(obj.y1, obj.y2) - 5, width: Math.abs(obj.x2 - obj.x1) + 10, height: Math.abs(obj.y2 - obj.y1) + 10 };
            case 'text':
                return { x: obj.x, y: obj.y - obj.fontSize, width: obj.width || 100, height: obj.fontSize };
            case 'path':
                if (obj.points.length === 0) return { x: 0, y: 0, width: 0, height: 0 };
                let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
                obj.points.forEach(p => { minX = Math.min(minX, p.x); minY = Math.min(minY, p.y); maxX = Math.max(maxX, p.x); maxY = Math.max(maxY, p.y); });
                return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
            default:
                return { x: 0, y: 0, width: 0, height: 0 };
        }
    }

    class Layer {
        constructor(name, type = 'vector') {
            this.id = ++appState.layerCounter;
            this.name = name || `Layer ${this.id}`;
            this.type = type;
            this.visible = true;
            this.locked = false;
            this.opacity = 100;
            this.objects = [];
        }
    }

    function initLayers() {
        appState.layers = [];
        appState.currentLayerIndex = 0;
        appState.layerCounter = 0;
        addLayer('Background');
    }

    function addLayer(name = null) {
        const layer = new Layer(name);
        appState.layers.unshift(layer);
        appState.currentLayerIndex = 0;
        updateLayersUI();
        saveToHistory();
        return layer;
    }

    function deleteCurrentLayer() {
        if (appState.layers.length <= 1) {
            showMessage('Cannot delete the last layer!');
            return;
        }
        if (confirm(`Delete layer "${appState.layers[appState.currentLayerIndex].name}"?`)) {
            appState.layers.splice(appState.currentLayerIndex, 1);
            if (appState.currentLayerIndex >= appState.layers.length) appState.currentLayerIndex = appState.layers.length - 1;
            updateLayersUI();
            updateCanvasTransform();
            saveToHistory('Delete Layer');
        }
    }

    function moveLayerUp() {
        if (appState.currentLayerIndex < appState.layers.length - 1) {
            const temp = appState.layers[appState.currentLayerIndex];
            appState.layers[appState.currentLayerIndex] = appState.layers[appState.currentLayerIndex + 1];
            appState.layers[appState.currentLayerIndex + 1] = temp;
            appState.currentLayerIndex++;
            updateLayersUI();
            updateCanvasTransform();
            saveToHistory('Move Layer Up');
        } else {
            showMessage('Layer is already at the top!');
        }
    }

    function moveLayerDown() {
        if (appState.currentLayerIndex > 0) {
            const temp = appState.layers[appState.currentLayerIndex];
            appState.layers[appState.currentLayerIndex] = appState.layers[appState.currentLayerIndex - 1];
            appState.layers[appState.currentLayerIndex - 1] = temp;
            appState.currentLayerIndex--;
            updateLayersUI();
            updateCanvasTransform();
            saveToHistory('Move Layer Down');
        } else {
            showMessage('Layer is already at the bottom!');
        }
    }

    function selectLayer(index) {
        appState.currentLayerIndex = index;
        appState.selectedObjects = [];
        updateLayersUI();
    }

    function toggleLayerVisibility(index) {
        appState.layers[index].visible = !appState.layers[index].visible;
        updateLayersUI();
        updateCanvasTransform();
    }

    function toggleLayerLock(index) {
        appState.layers[index].locked = !appState.layers[index].locked;
        updateLayersUI();
    }

    function updateLayersUI() {
        const layersList = document.getElementById('layers-list');
        layersList.innerHTML = '';
        for (let i = appState.layers.length - 1; i >= 0; i--) {
            const layer = appState.layers[i];
            const layerItem = document.createElement('div');
            layerItem.className = `layer-item ${i === appState.currentLayerIndex ? 'active' : ''} ${!layer.visible ? 'hidden' : ''}`;
            layerItem.innerHTML = `
                <div class="layer-thumbnail"><canvas width="40" height="40"></canvas></div>
                <div class="layer-info"><div class="layer-name">${layer.name}</div><div class="layer-type">${layer.type}</div></div>
                <div class="layer-controls">
                    <button class="layer-visibility ${layer.visible ? 'active' : ''}" data-index="${i}" title="Toggle Visibility"><i class="fas ${layer.visible ? 'fa-eye' : 'fa-eye-slash'}"></i></button>
                    <button class="layer-lock ${layer.locked ? 'active' : ''}" data-index="${i}" title="Toggle Lock"><i class="fas ${layer.locked ? 'fa-lock' : 'fa-lock-open'}"></i></button>
                </div>
            `;
            layerItem.addEventListener('click', (e) => { if (!e.target.closest('.layer-controls')) selectLayer(i); });
            layersList.appendChild(layerItem);
            const visibilityBtn = layerItem.querySelector('.layer-visibility');
            const lockBtn = layerItem.querySelector('.layer-lock');
            if (visibilityBtn) visibilityBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleLayerVisibility(parseInt(visibilityBtn.dataset.index)); });
            if (lockBtn) lockBtn.addEventListener('click', (e) => { e.stopPropagation(); toggleLayerLock(parseInt(lockBtn.dataset.index)); });
        }
    }

    function renderAllLayers() {
        for (let i = appState.layers.length - 1; i >= 0; i--) {
            const layer = appState.layers[i];
            if (!layer.visible) continue;
            ctx.save();
            ctx.globalAlpha = layer.opacity / 100;
            layer.objects.forEach(obj => renderObject(obj, ctx));
            ctx.restore();
        }
    }

    function renderObject(obj, context = ctx, isPreview = false) {
        context.save();
        if (isPreview) { context.globalAlpha = 0.5; context.setLineDash([5, 5]); }
        switch (obj.type) {
            case 'rectangle':
                if (!obj.noFill) { context.fillStyle = obj.fill; context.globalAlpha = (obj.opacity || 100) / 100; context.fillRect(obj.x, obj.y, obj.width, obj.height); }
                if (obj.strokeWidth > 0) { context.strokeStyle = obj.stroke; context.lineWidth = obj.strokeWidth; context.strokeRect(obj.x, obj.y, obj.width, obj.height); }
                break;
            case 'circle':
                context.beginPath();
                context.arc(obj.x, obj.y, obj.radius, 0, Math.PI * 2);
                if (!obj.noFill) { context.fillStyle = obj.fill; context.globalAlpha = (obj.opacity || 100) / 100; context.fill(); }
                if (obj.strokeWidth > 0) { context.strokeStyle = obj.stroke; context.lineWidth = obj.strokeWidth; context.stroke(); }
                break;
            case 'line':
                context.beginPath();
                context.moveTo(obj.x1, obj.y1);
                context.lineTo(obj.x2, obj.y2);
                context.strokeStyle = obj.stroke;
                context.lineWidth = obj.strokeWidth;
                context.stroke();
                break;
            case 'arrow':
                context.beginPath();
                context.moveTo(obj.x1, obj.y1);
                context.lineTo(obj.x2, obj.y2);
                context.strokeStyle = obj.stroke;
                context.lineWidth = obj.strokeWidth;
                context.stroke();
                const angle = Math.atan2(obj.y2 - obj.y1, obj.x2 - obj.x1);
                const headLength = 15;
                context.beginPath();
                context.moveTo(obj.x2, obj.y2);
                context.lineTo(obj.x2 - headLength * Math.cos(angle - Math.PI / 6), obj.y2 - headLength * Math.sin(angle - Math.PI / 6));
                context.lineTo(obj.x2 - headLength * Math.cos(angle + Math.PI / 6), obj.y2 - headLength * Math.sin(angle + Math.PI / 6));
                context.closePath();
                context.fillStyle = obj.stroke;
                context.fill();
                break;
            case 'text':
                let fontStyle = '';
                if (obj.bold) fontStyle += 'bold ';
                if (obj.italic) fontStyle += 'italic ';
                fontStyle += `${obj.fontSize}px ${obj.fontFamily}`;
                context.font = fontStyle;
                context.fillStyle = obj.color;
                context.globalAlpha = (obj.opacity || 100) / 100;
                context.textAlign = obj.align || 'left';
                context.textBaseline = 'alphabetic';
                const metrics = context.measureText(obj.text);
                obj.width = metrics.width;
                if (obj.underline) {
                    const underlineY = obj.y + 3;
                    context.beginPath();
                    context.moveTo(obj.x, underlineY);
                    context.lineTo(obj.x + obj.width, underlineY);
                    context.strokeStyle = obj.color;
                    context.lineWidth = 1;
                    context.stroke();
                }
                context.fillText(obj.text, obj.x, obj.y);
                break;
            case 'path':
                if (obj.points.length < 2) break;
                context.beginPath();
                context.moveTo(obj.points[0].x, obj.points[0].y);
                for (let i = 1; i < obj.points.length; i++) context.lineTo(obj.points[i].x, obj.points[i].y);
                context.strokeStyle = obj.color;
                context.lineWidth = obj.size;
                context.lineCap = 'round';
                context.lineJoin = 'round';
                context.globalAlpha = (obj.opacity || 100) / 100;
                context.globalCompositeOperation = obj.isEraser ? 'destination-out' : 'source-over';
                context.stroke();
                break;
        }
        context.restore();
    }

    function setTool(toolName) {
        appState.previousTool = appState.currentTool;
        appState.currentTool = toolName;
        document.querySelectorAll('.tool-btn').forEach(btn => btn.classList.remove('active'));
        const toolBtn = document.getElementById(`${toolName}-tool`);
        if (toolBtn) toolBtn.classList.add('active');
        const toolNames = { select: 'Select', pen: 'Pen', eraser: 'Eraser', rectangle: 'Rectangle', circle: 'Circle', line: 'Line', arrow: 'Arrow', text: 'Text', hand: 'Hand' };
        document.getElementById('current-tool').textContent = `Tool: ${toolNames[toolName] || toolName}`;
        updateCursor();
        updatePropertiesPanel();
    }

    function updateCursor() {
        switch (appState.currentTool) {
            case 'pen': canvas.style.cursor = 'crosshair'; break;
            case 'eraser': canvas.style.cursor = 'url("data:image/svg+xml,%3Csvg xmlns=\'http://www.w3.org/2000/svg\' width=\'24\' height=\'24\' viewBox=\'0 0 24 24\'%3E%3Cpath fill=\'%23000000\' d=\'M15.14,3C14.63,3 14.12,3.2 13.73,3.59L2.59,14.73C1.81,15.5 1.81,16.77 2.59,17.56L5.03,20H12.69L21.41,11.27C22.2,10.5 22.2,9.23 21.41,8.44L16.56,3.59C16.17,3.2 15.65,3 15.14,3M17,18L15,20H22V18\'/%3E%3C/svg%3E") 0 24, auto'; break;
            case 'text': canvas.style.cursor = 'text'; break;
            case 'hand': canvas.style.cursor = 'grab'; break;
            case 'select': canvas.style.cursor = 'default'; break;
            default: canvas.style.cursor = 'crosshair';
        }
    }

    function updatePropertiesPanel() {
        document.getElementById('brush-properties').style.display = 'none';
        document.getElementById('shape-properties').style.display = 'none';
        document.getElementById('text-properties').style.display = 'none';
        switch (appState.currentTool) {
            case 'pen':
            case 'eraser': document.getElementById('brush-properties').style.display = 'block'; break;
            case 'rectangle':
            case 'circle':
            case 'line':
            case 'arrow': document.getElementById('shape-properties').style.display = 'block'; break;
            case 'text': document.getElementById('text-properties').style.display = 'block'; break;
        }
    }

    function getCanvasCoordinates(e) {
        const rect = canvas.getBoundingClientRect();
        let x = (e.clientX - rect.left) / appState.zoom;
        let y = (e.clientY - rect.top) / appState.zoom;
        if (appState.snapToGrid) { x = snapToGrid(x); y = snapToGrid(y); }
        if (appState.snapToGuides) { x = snapToGuides(x, 'vertical'); y = snapToGuides(y, 'horizontal'); }
        return [x, y];
    }

    function snapToGrid(value) {
        const gridSize = appState.gridSize;
        const remainder = value % gridSize;
        if (Math.abs(remainder) < appState.snapTolerance) return value - remainder;
        else if (Math.abs(remainder - gridSize) < appState.snapTolerance) return value - remainder + gridSize;
        return value;
    }

    function snapToGuides(value, type) {
        const guides = appState.guides.filter(g => g.type === type);
        for (const guide of guides) if (Math.abs(value - guide.position) < appState.snapTolerance) return guide.position;
        return value;
    }

    function startDrawing(e) {
        if (appState.currentTool === 'hand') {
            appState.isPanning = true;
            appState.panStartX = e.clientX - appState.panX;
            appState.panStartY = e.clientY - appState.panY;
            canvas.style.cursor = 'grabbing';
            return;
        }
        
        const [x, y] = getCanvasCoordinates(e);
        appState.isDrawing = true;
        appState.startX = x;
        appState.startY = y;
        appState.lastX = x;
        appState.lastY = y;
        const currentLayer = appState.layers[appState.currentLayerIndex];
        
        if (currentLayer.locked) {
            showMessage('Layer is locked!');
            appState.isDrawing = false;
            return;
        }
        
        switch (appState.currentTool) {
            case 'pen':
                currentLayer.objects.push({ type: 'path', points: [{ x, y }], color: appState.primaryColor, size: appState.brushSize, opacity: appState.brushOpacity, isEraser: false });
                break;
            case 'eraser':
                currentLayer.objects.push({ type: 'path', points: [{ x, y }], color: '#ffffff', size: appState.brushSize, opacity: 100, isEraser: true });
                break;
            case 'rectangle':
                shapePreview = { type: 'rectangle', x, y, width: 0, height: 0, fill: appState.shapeFill, stroke: appState.shapeStroke, strokeWidth: appState.strokeWidth, noFill: appState.noFill, opacity: 100 };
                break;
            case 'circle':
                shapePreview = { type: 'circle', x, y, radius: 0, fill: appState.shapeFill, stroke: appState.shapeStroke, strokeWidth: appState.strokeWidth, noFill: appState.noFill, opacity: 100 };
                break;
            case 'line':
                shapePreview = { type: 'line', x1: x, y1: y, x2: x, y2: y, stroke: appState.shapeStroke, strokeWidth: appState.strokeWidth };
                break;
            case 'arrow':
                shapePreview = { type: 'arrow', x1: x, y1: y, x2: x, y2: y, stroke: appState.shapeStroke, strokeWidth: appState.strokeWidth };
                break;
            case 'text':
                appState.textInputPosition = { x, y };
                showTextInput(x, y);
                appState.isDrawing = false;
                break;
            case 'select':
                const clickedOnSelection = checkClickOnSelection(x, y);
                if (!clickedOnSelection) selectObjectAt(x, y);
                break;
        }
        updateCanvasTransform();
    }

    function draw(e) {
        if (appState.isPanning) {
            appState.panX = e.clientX - appState.panStartX;
            appState.panY = e.clientY - appState.panStartY;
            applyViewTransform();
            return;
        }
        
        if (!appState.isDrawing) return;
        const [x, y] = getCanvasCoordinates(e);
        document.getElementById('coordinates').textContent = `X: ${Math.round(x)}, Y: ${Math.round(y)}`;
        const currentLayer = appState.layers[appState.currentLayerIndex];
        
        switch (appState.currentTool) {
            case 'pen':
            case 'eraser':
                const lastPath = currentLayer.objects[currentLayer.objects.length - 1];
                if (lastPath && lastPath.type === 'path') lastPath.points.push({ x, y });
                break;
            case 'rectangle':
                if (shapePreview) { shapePreview.width = x - appState.startX; shapePreview.height = y - appState.startY; }
                break;
            case 'circle':
                if (shapePreview) { const dx = x - appState.startX; const dy = y - appState.startY; shapePreview.radius = Math.sqrt(dx * dx + dy * dy); }
                break;
            case 'line':
            case 'arrow':
                if (shapePreview) { shapePreview.x2 = x; shapePreview.y2 = y; }
                break;
        }
        appState.lastX = x;
        appState.lastY = y;
        updateCanvasTransform();
    }

    function stopDrawing() {
        if (appState.isPanning) {
            appState.isPanning = false;
            canvas.style.cursor = 'grab';
            return;
        }
        
        if (!appState.isDrawing) return;
        appState.isDrawing = false;
        const currentLayer = appState.layers[appState.currentLayerIndex];
        
        let actionName = null;
        
        switch (appState.currentTool) {
            case 'rectangle':
            case 'circle':
            case 'line':
            case 'arrow':
                if (shapePreview) {
                    const hasValidShape = checkValidShape(shapePreview);
                    if (hasValidShape) {
                        currentLayer.objects.push({ ...shapePreview });
                        actionName = `Draw ${capitalizeFirst(appState.currentTool)}`;
                    }
                    shapePreview = null;
                }
                break;
            case 'pen':
                const lastPenPath = currentLayer.objects[currentLayer.objects.length - 1];
                if (lastPenPath && lastPenPath.type === 'path' && lastPenPath.points.length >= 2) {
                    actionName = 'Draw Path';
                } else if (lastPenPath) {
                    currentLayer.objects.pop();
                }
                break;
            case 'eraser':
                const lastEraserPath = currentLayer.objects[currentLayer.objects.length - 1];
                if (lastEraserPath && lastEraserPath.type === 'path' && lastEraserPath.points.length >= 2) {
                    actionName = 'Erase';
                } else if (lastEraserPath) {
                    currentLayer.objects.pop();
                }
                break;
        }
        
        if (actionName) {
            saveToHistory(actionName);
        }
        updateLayersUI();
        updateCanvasTransform();
    }

    function checkValidShape(shape) {
        switch (shape.type) {
            case 'rectangle':
                return Math.abs(shape.width) > 2 || Math.abs(shape.height) > 2;
            case 'circle':
                return shape.radius > 2;
            case 'line':
            case 'arrow':
                const dx = shape.x2 - shape.x1;
                const dy = shape.y2 - shape.y1;
                return Math.sqrt(dx * dx + dy * dy) > 2;
            default:
                return false;
        }
    }

    function capitalizeFirst(str) {
        return str.charAt(0).toUpperCase() + str.slice(1);
    }

    function selectObjectAt(x, y) {
        appState.selectedObjects = [];
        const currentLayer = appState.layers[appState.currentLayerIndex];
        for (let i = currentLayer.objects.length - 1; i >= 0; i--) {
            const obj = currentLayer.objects[i];
            if (isPointInObject(x, y, obj)) { appState.selectedObjects = [obj]; break; }
        }
        updateCanvasTransform();
    }

    function isPointInObject(x, y, obj) {
        const bounds = getObjectBounds(obj);
        return x >= bounds.x && x <= bounds.x + bounds.width && y >= bounds.y && y <= bounds.y + bounds.height;
    }

    function checkClickOnSelection(x, y) {
        for (const obj of appState.selectedObjects) if (isPointInObject(x, y, obj)) return true;
        return false;
    }

    function selectAll() {
        const currentLayer = appState.layers[appState.currentLayerIndex];
        appState.selectedObjects = [...currentLayer.objects];
        updateCanvasTransform();
    }

    function deselectAll() {
        appState.selectedObjects = [];
        updateCanvasTransform();
    }

    function updateSelectedObjectProperty(property, value) {
        if (appState.selectedObjects.length === 0) return false;
        
        let updated = false;
        const currentLayer = appState.layers[appState.currentLayerIndex];
        
        for (const obj of appState.selectedObjects) {
            if (property === 'fill' && (obj.type === 'rectangle' || obj.type === 'circle')) {
                obj.fill = value;
                updated = true;
            } else if (property === 'stroke' && (obj.type === 'rectangle' || obj.type === 'circle' || obj.type === 'line' || obj.type === 'arrow')) {
                obj.stroke = value;
                updated = true;
            } else if (property === 'strokeWidth' && (obj.type === 'rectangle' || obj.type === 'circle' || obj.type === 'line' || obj.type === 'arrow')) {
                obj.strokeWidth = value;
                updated = true;
            } else if (property === 'noFill' && (obj.type === 'rectangle' || obj.type === 'circle')) {
                obj.noFill = value;
                updated = true;
            } else if (property === 'fontFamily' && obj.type === 'text') {
                obj.fontFamily = value;
                updated = true;
            } else if (property === 'fontSize' && obj.type === 'text') {
                obj.fontSize = value;
                updated = true;
            } else if (property === 'color' && obj.type === 'text') {
                obj.color = value;
                updated = true;
            } else if (property === 'bold' && obj.type === 'text') {
                obj.bold = value;
                updated = true;
            } else if (property === 'italic' && obj.type === 'text') {
                obj.italic = value;
                updated = true;
            } else if (property === 'underline' && obj.type === 'text') {
                obj.underline = value;
                updated = true;
            } else if (property === 'align' && obj.type === 'text') {
                obj.align = value;
                updated = true;
            }
        }
        
        if (updated) {
            updateCanvasTransform();
            updateLayersUI();
        }
        
        return updated;
    }

    function deleteSelected() {
        if (appState.selectedObjects.length === 0) return;
        const currentLayer = appState.layers[appState.currentLayerIndex];
        appState.selectedObjects.forEach(obj => {
            const index = currentLayer.objects.indexOf(obj);
            if (index > -1) currentLayer.objects.splice(index, 1);
        });
        appState.selectedObjects = [];
        saveToHistory();
        updateLayersUI();
        updateCanvasTransform();
    }

    let isEditingInlineText = false;

    function showTextInput(x, y) {
        const inlineInput = document.getElementById('inline-text-input');
        const textarea = document.getElementById('inline-text-area');
        
        if (!inlineInput || !textarea) {
            const overlay = document.getElementById('text-input-overlay');
            const overlayTextarea = document.getElementById('text-input-area');
            if (overlay && overlayTextarea) {
                overlay.style.display = 'flex';
                overlayTextarea.value = '';
                setTimeout(() => overlayTextarea.focus(), 50);
                overlayTextarea.style.fontFamily = appState.fontFamily;
                overlayTextarea.style.fontSize = `${appState.fontSize}px`;
                overlayTextarea.style.color = appState.textColor;
                overlayTextarea.style.fontWeight = appState.textBold ? 'bold' : 'normal';
                overlayTextarea.style.fontStyle = appState.textItalic ? 'italic' : 'normal';
                overlayTextarea.style.textDecoration = appState.textUnderline ? 'underline' : 'none';
                overlayTextarea.style.textAlign = appState.textAlign;
            }
            return;
        }
        
        isEditingInlineText = true;
        
        inlineInput.style.display = 'block';
        inlineInput.style.left = `${x}px`;
        inlineInput.style.top = `${y - appState.fontSize * 0.7}px`;
        inlineInput.style.transformOrigin = 'left top';
        inlineInput.style.transform = `scale(${1 / appState.zoom})`;
        
        textarea.value = '';
        textarea.style.fontFamily = appState.fontFamily;
        textarea.style.fontSize = `${appState.fontSize * appState.zoom}px`;
        textarea.style.color = appState.textColor;
        textarea.style.fontWeight = appState.textBold ? 'bold' : 'normal';
        textarea.style.fontStyle = appState.textItalic ? 'italic' : 'normal';
        textarea.style.textDecoration = appState.textUnderline ? 'underline' : 'none';
        textarea.style.textAlign = appState.textAlign;
        textarea.style.minWidth = `${100 * appState.zoom}px`;
        textarea.style.minHeight = `${(appState.fontSize + 10) * appState.zoom}px`;
        
        setTimeout(() => {
            if (isEditingInlineText) {
                textarea.focus();
            }
        }, 50);
    }

    function hideTextInput() {
        const overlay = document.getElementById('text-input-overlay');
        if (overlay) overlay.style.display = 'none';
        
        const inlineInput = document.getElementById('inline-text-input');
        if (inlineInput) inlineInput.style.display = 'none';
        
        isEditingInlineText = false;
    }

    function confirmInlineText() {
        const textarea = document.getElementById('inline-text-area');
        if (!textarea) {
            confirmText();
            return;
        }
        
        const text = textarea.value.trim();
        if (text) {
            const currentLayer = appState.layers[appState.currentLayerIndex];
            currentLayer.objects.push({ 
                type: 'text', 
                text, 
                x: appState.textInputPosition.x, 
                y: appState.textInputPosition.y, 
                fontFamily: appState.fontFamily, 
                fontSize: appState.fontSize, 
                color: appState.textColor, 
                bold: appState.textBold, 
                italic: appState.textItalic, 
                underline: appState.textUnderline, 
                align: appState.textAlign, 
                opacity: 100 
            });
            saveToHistory('Add Text');
            updateLayersUI();
            updateCanvasTransform();
        }
        hideTextInput();
    }

    function confirmText() {
        const textarea = document.getElementById('text-input-area');
        if (!textarea) {
            hideTextInput();
            return;
        }
        const text = textarea.value.trim();
        if (text) {
            const currentLayer = appState.layers[appState.currentLayerIndex];
            currentLayer.objects.push({ 
                type: 'text', 
                text, 
                x: appState.textInputPosition.x, 
                y: appState.textInputPosition.y, 
                fontFamily: appState.fontFamily, 
                fontSize: appState.fontSize, 
                color: appState.textColor, 
                bold: appState.textBold, 
                italic: appState.textItalic, 
                underline: appState.textUnderline, 
                align: appState.textAlign, 
                opacity: 100 
            });
            saveToHistory('Add Text');
            updateLayersUI();
            updateCanvasTransform();
        }
        hideTextInput();
    }

    function getStateSnapshot() {
        return {
            layers: JSON.parse(JSON.stringify(appState.layers)),
            currentLayerIndex: appState.currentLayerIndex,
            canvasWidth: appState.canvasWidth,
            canvasHeight: appState.canvasHeight,
            canvasBackgroundColor: appState.canvasBackgroundColor,
            canvasTransparent: appState.canvasTransparent
        };
    }

    function isStateSignificantlyDifferent(snapshot1, snapshot2) {
        if (!snapshot1 || !snapshot2) return true;
        
        if (snapshot1.layers.length !== snapshot2.layers.length) return true;
        
        for (let i = 0; i < snapshot1.layers.length; i++) {
            if (snapshot1.layers[i].objects.length !== snapshot2.layers[i].objects.length) {
                return true;
            }
        }
        
        return false;
    }

    let lastSavedState = null;

    function saveToHistory(actionName = 'Change') {
        const currentState = getStateSnapshot();
        
        if (!isStateSignificantlyDifferent(lastSavedState, currentState)) {
            return;
        }
        
        if (appState.historyIndex < appState.history.length - 1) {
            appState.history = appState.history.slice(0, appState.historyIndex + 1);
        }
        
        const snapshot = {
            ...currentState,
            actionName: actionName,
            timestamp: Date.now()
        };
        
        appState.history.push(snapshot);
        appState.historyIndex = appState.history.length - 1;
        lastSavedState = currentState;
        
        if (appState.history.length > appState.maxHistory) {
            appState.history.shift();
            appState.historyIndex--;
        }
        
        updateHistoryUI();
    }

    function undo() {
        if (appState.historyIndex > 0) { appState.historyIndex--; loadFromHistory(); }
        else showMessage('Nothing to undo!');
    }

    function redo() {
        if (appState.historyIndex < appState.history.length - 1) { appState.historyIndex++; loadFromHistory(); }
        else showMessage('Nothing to redo!');
    }

    function loadFromHistory() {
        const snapshot = appState.history[appState.historyIndex];
        appState.layers = JSON.parse(JSON.stringify(snapshot.layers));
        appState.currentLayerIndex = snapshot.currentLayerIndex;
        appState.canvasWidth = snapshot.canvasWidth;
        appState.canvasHeight = snapshot.canvasHeight;
        appState.canvasBackgroundColor = snapshot.canvasBackgroundColor;
        appState.canvasTransparent = snapshot.canvasTransparent;
        appState.selectedObjects = [];
        lastSavedState = getStateSnapshot();
        updateLayersUI();
        updateHistoryUI();
        resizeCanvas();
    }

    function updateHistoryUI() {
        const historyList = document.getElementById('history-list');
        historyList.innerHTML = '';
        appState.history.forEach((snapshot, index) => {
            const historyItem = document.createElement('div');
            historyItem.className = `history-item ${index === appState.historyIndex ? 'active' : ''}`;
            const time = new Date(snapshot.timestamp);
            const timeStr = time.toLocaleTimeString();
            const actionName = snapshot.actionName || `State ${index + 1}`;
            historyItem.innerHTML = `<div class="history-info"><div class="history-name">${actionName}</div><div class="history-time">${timeStr}</div></div>`;
            historyItem.addEventListener('click', () => { appState.historyIndex = index; loadFromHistory(); });
            historyList.appendChild(historyItem);
        });
    }

    function clearHistory() {
        if (confirm('Clear all history? This cannot be undone.')) {
            const currentSnapshot = appState.history[appState.historyIndex];
            appState.history = [currentSnapshot];
            appState.historyIndex = 0;
            updateHistoryUI();
            showMessage('History cleared.');
        }
    }

    function zoomIn() {
        appState.zoom = Math.min(appState.zoom * 1.2, 5);
        applyViewTransform();
    }
    
    function zoomOut() {
        appState.zoom = Math.max(appState.zoom / 1.2, 0.1);
        applyViewTransform();
    }
    
    function resetZoom() {
        appState.zoom = 1;
        appState.panX = 0;
        appState.panY = 0;
        applyViewTransform();
    }
    
    function updateZoomDisplay() {
        document.getElementById('zoom-level').textContent = `${Math.round(appState.zoom * 100)}%`;
    }

    function newProject() {
        if (confirm('Create a new project? Unsaved changes will be lost.')) {
            appState.canvasWidth = 1200; appState.canvasHeight = 800; appState.canvasBackgroundColor = '#ffffff'; appState.canvasTransparent = false;
            appState.zoom = 1; appState.panX = 0; appState.panY = 0; appState.selectedObjects = [];
            appState.projectName = 'Untitled'; appState.projectPath = null;
            initLayers();
            appState.history = []; appState.historyIndex = -1;
            updateZoomDisplay(); resizeCanvas(); saveToHistory();
            showMessage('New project created.');
        }
    }

    function saveProject() { saveProjectAs(); }

    function saveProjectAs() {
        const projectData = { version: '2.0', name: appState.projectName, canvas: { width: appState.canvasWidth, height: appState.canvasHeight, backgroundColor: appState.canvasBackgroundColor, transparent: appState.canvasTransparent }, layers: JSON.parse(JSON.stringify(appState.layers)), guides: [...appState.guides], grid: { size: appState.gridSize, color: appState.gridColor, show: appState.showGrid } };
        const jsonString = JSON.stringify(projectData, null, 2);
        const blob = new Blob([jsonString], { type: 'application/json' });
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.download = `${appState.projectName}.json`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
        showMessage('Project saved successfully!');
    }

    function openProject() { document.getElementById('file-input').click(); }

    function loadProject(file) {
        const reader = new FileReader();
        reader.onload = function(e) {
            try {
                const projectData = JSON.parse(e.target.result);
                appState.canvasWidth = projectData.canvas.width;
                appState.canvasHeight = projectData.canvas.height;
                appState.canvasBackgroundColor = projectData.canvas.backgroundColor;
                appState.canvasTransparent = projectData.canvas.transparent;
                appState.layers = JSON.parse(JSON.stringify(projectData.layers));
                appState.currentLayerIndex = 0;
                appState.layerCounter = Math.max(...appState.layers.map(l => l.id), 0);
                appState.guides = projectData.guides || [];
                if (projectData.grid) { appState.gridSize = projectData.grid.size; appState.gridColor = projectData.grid.color; appState.showGrid = projectData.grid.show; }
                appState.projectName = projectData.name || 'Untitled';
                appState.selectedObjects = [];
                appState.zoom = 1; appState.panX = 0; appState.panY = 0;
                updateLayersUI(); updateZoomDisplay(); resizeCanvas();
                appState.history = []; appState.historyIndex = -1; saveToHistory();
                showMessage('Project loaded successfully!');
            } catch (error) {
                showMessage('Error loading project: Invalid file format.');
                console.error(error);
            }
        };
        reader.readAsText(file);
    }

    function showExportModal() {
        document.getElementById('export-modal').classList.add('active');
        document.getElementById('export-width').value = appState.canvasWidth;
        document.getElementById('export-height').value = appState.canvasHeight;
    }

    function hideExportModal() { document.getElementById('export-modal').classList.remove('active'); }

    function exportDrawing() {
        const format = document.getElementById('export-format').value;
        const quality = parseInt(document.getElementById('jpeg-quality').value) / 100;
        const sizeOption = document.querySelector('input[name="export-size"]:checked').value;
        const transparentBg = document.getElementById('transparent-bg').checked;
        let exportWidth = appState.canvasWidth;
        let exportHeight = appState.canvasHeight;
        if (sizeOption === 'custom') { exportWidth = parseInt(document.getElementById('export-width').value); exportHeight = parseInt(document.getElementById('export-height').value); }
        const exportCanvas = document.createElement('canvas');
        exportCanvas.width = exportWidth;
        exportCanvas.height = exportHeight;
        const exportCtx = exportCanvas.getContext('2d');
        const scaleX = exportWidth / appState.canvasWidth;
        const scaleY = exportHeight / appState.canvasHeight;
        if (!transparentBg || format === 'jpeg') { exportCtx.fillStyle = appState.canvasBackgroundColor; exportCtx.fillRect(0, 0, exportWidth, exportHeight); }
        exportCtx.scale(scaleX, scaleY);
        for (let i = appState.layers.length - 1; i >= 0; i--) {
            const layer = appState.layers[i];
            if (!layer.visible) continue;
            exportCtx.globalAlpha = layer.opacity / 100;
            layer.objects.forEach(obj => renderObject(obj, exportCtx));
        }
        switch (format) {
            case 'png': downloadAsImage(exportCanvas, 'png'); break;
            case 'jpeg': downloadAsImage(exportCanvas, 'jpeg', quality); break;
            case 'svg': exportAsSVG(exportWidth, exportHeight, transparentBg); break;
            case 'json': saveProjectAs(); break;
        }
        hideExportModal();
    }

    function downloadAsImage(canvas, format, quality = 0.9) {
        const date = new Date();
        const formattedDate = `${date.getFullYear()}-${date.getMonth()+1}-${date.getDate()}`;
        const mimeType = format === 'jpeg' ? 'image/jpeg' : 'image/png';
        const link = document.createElement('a');
        link.download = `sketch_${formattedDate}.${format}`;
        link.href = canvas.toDataURL(mimeType, quality);
        link.click();
        showMessage('Image exported successfully!');
    }

    function exportAsSVG(width, height, transparentBg) {
        let svgContent = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${appState.canvasWidth} ${appState.canvasHeight}">`;
        if (!transparentBg) svgContent += `<rect width="${appState.canvasWidth}" height="${appState.canvasHeight}" fill="${appState.canvasBackgroundColor}"/>`;
        for (let i = appState.layers.length - 1; i >= 0; i--) {
            const layer = appState.layers[i];
            if (!layer.visible) continue;
            const opacity = layer.opacity / 100;
            svgContent += `<g opacity="${opacity}">`;
            layer.objects.forEach(obj => {
                switch (obj.type) {
                    case 'rectangle':
                        let rect = `<rect x="${obj.x}" y="${obj.y}" width="${Math.abs(obj.width)}" height="${Math.abs(obj.height)}"`;
                        if (!obj.noFill) rect += ` fill="${obj.fill}"`; else rect += ` fill="none"`;
                        if (obj.strokeWidth > 0) rect += ` stroke="${obj.stroke}" stroke-width="${obj.strokeWidth}"`;
                        svgContent += rect + `/>`;
                        break;
                    case 'circle':
                        let circle = `<circle cx="${obj.x}" cy="${obj.y}" r="${obj.radius}"`;
                        if (!obj.noFill) circle += ` fill="${obj.fill}"`; else circle += ` fill="none"`;
                        if (obj.strokeWidth > 0) circle += ` stroke="${obj.stroke}" stroke-width="${obj.strokeWidth}"`;
                        svgContent += circle + `/>`;
                        break;
                    case 'line':
                    case 'arrow':
                        svgContent += `<line x1="${obj.x1}" y1="${obj.y1}" x2="${obj.x2}" y2="${obj.y2}" stroke="${obj.stroke}" stroke-width="${obj.strokeWidth}"/>`;
                        break;
                    case 'text':
                        let fontStyle = '';
                        if (obj.bold) fontStyle += 'font-weight: bold; ';
                        if (obj.italic) fontStyle += 'font-style: italic; ';
                        let deco = obj.underline ? 'underline' : 'none';
                        svgContent += `<text x="${obj.x}" y="${obj.y}" font-family="${obj.fontFamily}" font-size="${obj.fontSize}" fill="${obj.color}" text-anchor="${obj.align}" style="${fontStyle}text-decoration: ${deco};">${obj.text}</text>`;
                        break;
                    case 'path':
                        if (obj.points.length < 2) break;
                        let d = `M ${obj.points[0].x} ${obj.points[0].y}`;
                        for (let i = 1; i < obj.points.length; i++) d += ` L ${obj.points[i].x} ${obj.points[i].y}`;
                        svgContent += `<path d="${d}" stroke="${obj.color}" stroke-width="${obj.size}" fill="none" stroke-linecap="round" stroke-linejoin="round"/>`;
                        break;
                }
            });
            svgContent += `</g>`;
        }
        svgContent += `</svg>`;
        const blob = new Blob([svgContent], { type: 'image/svg+xml' });
        const url = URL.createObjectURL(blob);
        const date = new Date();
        const formattedDate = `${date.getFullYear()}-${date.getMonth()+1}-${date.getDate()}`;
        const link = document.createElement('a');
        link.download = `sketch_${formattedDate}.svg`;
        link.href = url;
        link.click();
        URL.revokeObjectURL(url);
        showMessage('SVG exported successfully!');
    }

    function showCanvasSettingsModal() {
        document.getElementById('canvas-settings-modal').classList.add('active');
        document.getElementById('canvas-width').value = appState.canvasWidth;
        document.getElementById('canvas-height').value = appState.canvasHeight;
        document.getElementById('canvas-bg-color').value = appState.canvasBackgroundColor;
        document.getElementById('canvas-transparent-bg').checked = appState.canvasTransparent;
    }

    function hideCanvasSettingsModal() { document.getElementById('canvas-settings-modal').classList.remove('active'); }

    function applyCanvasSettings() {
        appState.canvasWidth = parseInt(document.getElementById('canvas-width').value);
        appState.canvasHeight = parseInt(document.getElementById('canvas-height').value);
        appState.canvasBackgroundColor = document.getElementById('canvas-bg-color').value;
        appState.canvasTransparent = document.getElementById('canvas-transparent-bg').checked;
        resizeCanvas();
        saveToHistory();
        hideCanvasSettingsModal();
        showMessage('Canvas settings applied.');
    }

    function initTemplates() {
        appState.templates = [
            { name: 'Blank', width: 1200, height: 800, bgColor: '#ffffff' },
            { name: 'Social Media Post', width: 1080, height: 1080, bgColor: '#ffffff' },
            { name: 'Banner', width: 1920, height: 480, bgColor: '#ffffff' },
            { name: 'Business Card', width: 350, height: 200, bgColor: '#ffffff' },
            { name: 'A4 Portrait', width: 595, height: 842, bgColor: '#ffffff' },
            { name: 'A4 Landscape', width: 842, height: 595, bgColor: '#ffffff' }
        ];
    }

    function showTemplatesModal() {
        document.getElementById('templates-modal').classList.add('active');
        renderTemplates();
    }

    function hideTemplatesModal() { document.getElementById('templates-modal').classList.remove('active'); }

    function renderTemplates() {
        const grid = document.getElementById('templates-grid');
        grid.innerHTML = '';
        appState.templates.forEach((template, index) => {
            const item = document.createElement('div');
            item.className = `template-item ${appState.selectedTemplate === index ? 'selected' : ''}`;
            item.innerHTML = `<div class="template-preview"><canvas width="120" height="90"></canvas></div><div class="template-name">${template.name}</div><div class="template-size">${template.width} × ${template.height}</div>`;
            item.addEventListener('click', () => { appState.selectedTemplate = index; renderTemplates(); });
            grid.appendChild(item);
            const previewCanvas = item.querySelector('canvas');
            const previewCtx = previewCanvas.getContext('2d');
            const scaleX = 120 / template.width;
            const scaleY = 90 / template.height;
            const scale = Math.min(scaleX, scaleY);
            const offsetX = (120 - template.width * scale) / 2;
            const offsetY = (90 - template.height * scale) / 2;
            previewCtx.fillStyle = template.bgColor;
            previewCtx.fillRect(offsetX, offsetY, template.width * scale, template.height * scale);
            previewCtx.strokeStyle = '#e0e0e0';
            previewCtx.strokeRect(offsetX, offsetY, template.width * scale, template.height * scale);
        });
    }

    function applyTemplate() {
        if (appState.selectedTemplate === null) { showMessage('Please select a template.'); return; }
        const template = appState.templates[appState.selectedTemplate];
        if (confirm(`Apply template "${template.name}"? This will clear the current canvas.`)) {
            appState.canvasWidth = template.width;
            appState.canvasHeight = template.height;
            appState.canvasBackgroundColor = template.bgColor;
            initLayers();
            resizeCanvas();
            saveToHistory();
            hideTemplatesModal();
            showMessage(`Template "${template.name}" applied.`);
        }
    }

    function showShortcutsModal() { document.getElementById('shortcuts-modal').classList.add('active'); }
    function hideShortcutsModal() { document.getElementById('shortcuts-modal').classList.remove('active'); }
    function showAboutModal() { document.getElementById('about-modal').classList.add('active'); }
    function hideAboutModal() { document.getElementById('about-modal').classList.remove('active'); }

    function showMessage(message) {
        let messageEl = document.getElementById('message-popup');
        if (!messageEl) { messageEl = document.createElement('div'); messageEl.id = 'message-popup'; document.body.appendChild(messageEl); }
        messageEl.textContent = message;
        messageEl.style.opacity = '1';
        setTimeout(() => { messageEl.style.opacity = '0'; }, 3000);
    }

    function handleTouchStart(e) {
        e.preventDefault();
        const touch = e.touches[0];
        const mouseEvent = new MouseEvent('mousedown', { clientX: touch.clientX, clientY: touch.clientY });
        canvas.dispatchEvent(mouseEvent);
    }

    function handleTouchMove(e) {
        e.preventDefault();
        const touch = e.touches[0];
        const mouseEvent = new MouseEvent('mousemove', { clientX: touch.clientX, clientY: touch.clientY });
        canvas.dispatchEvent(mouseEvent);
    }

    function handleKeyboardShortcuts(e) {
        if (e.key === 'v' && !e.ctrlKey && !e.metaKey) setTool('select');
        if (e.key === 'p' && !e.ctrlKey && !e.metaKey) setTool('pen');
        if (e.key === 'e' && !e.ctrlKey && !e.metaKey) setTool('eraser');
        if (e.key === 'r' && !e.ctrlKey && !e.metaKey) setTool('rectangle');
        if (e.key === 'o' && !e.ctrlKey && !e.metaKey) setTool('circle');
        if (e.key === 'l' && !e.ctrlKey && !e.metaKey) setTool('line');
        if (e.key === 'a' && !e.ctrlKey && !e.metaKey) setTool('arrow');
        if (e.key === 't' && !e.ctrlKey && !e.metaKey) setTool('text');
        if (e.key === 'h' && !e.ctrlKey && !e.metaKey) setTool('hand');
        if ((e.ctrlKey || e.metaKey) && e.key === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'y') { e.preventDefault(); redo(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'a') { e.preventDefault(); selectAll(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'd') { e.preventDefault(); deselectAll(); }
        if ((e.key === 'Delete' || e.key === 'Backspace') && document.activeElement.tagName !== 'INPUT' && document.activeElement.tagName !== 'TEXTAREA') deleteSelected();
        if (e.key === '+' && !e.ctrlKey && !e.metaKey) zoomIn();
        if (e.key === '-' && !e.ctrlKey && !e.metaKey) zoomOut();
        if (e.key === '0' && !e.ctrlKey && !e.metaKey) resetZoom();
        if ((e.ctrlKey || e.metaKey) && e.key === 's') { e.preventDefault(); e.shiftKey ? saveProjectAs() : saveProject(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'o') { e.preventDefault(); openProject(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'n') { e.preventDefault(); newProject(); }
        if ((e.ctrlKey || e.metaKey) && e.key === 'e') { e.preventDefault(); showExportModal(); }
    }

    function setupEventListeners() {
        canvas.addEventListener('mousedown', startDrawing);
        canvas.addEventListener('mousemove', draw);
        canvas.addEventListener('mouseup', stopDrawing);
        canvas.addEventListener('mouseout', stopDrawing);
        canvas.addEventListener('touchstart', handleTouchStart);
        canvas.addEventListener('touchmove', handleTouchMove);
        canvas.addEventListener('touchend', stopDrawing);
        canvas.addEventListener('mousemove', (e) => { const [x, y] = getCanvasCoordinates(e); document.getElementById('coordinates').textContent = `X: ${Math.round(x)}, Y: ${Math.round(y)}`; });
        
        document.getElementById('select-tool').addEventListener('click', () => setTool('select'));
        document.getElementById('pen-tool').addEventListener('click', () => setTool('pen'));
        document.getElementById('eraser-tool').addEventListener('click', () => setTool('eraser'));
        document.getElementById('rectangle-tool').addEventListener('click', () => setTool('rectangle'));
        document.getElementById('circle-tool').addEventListener('click', () => setTool('circle'));
        document.getElementById('line-tool').addEventListener('click', () => setTool('line'));
        document.getElementById('arrow-tool').addEventListener('click', () => setTool('arrow'));
        document.getElementById('text-tool').addEventListener('click', () => setTool('text'));
        document.getElementById('hand-tool').addEventListener('click', () => setTool('hand'));
        
        document.getElementById('brush-size').addEventListener('input', (e) => { appState.brushSize = parseInt(e.target.value); document.getElementById('size-display').textContent = appState.brushSize; });
        document.getElementById('brush-opacity').addEventListener('input', (e) => { appState.brushOpacity = parseInt(e.target.value); document.getElementById('opacity-display').textContent = `${appState.brushOpacity}%`; });
        document.getElementById('brush-hardness').addEventListener('input', (e) => { appState.brushHardness = parseInt(e.target.value); document.getElementById('hardness-display').textContent = `${appState.brushHardness}%`; });
        
        document.getElementById('shape-fill').addEventListener('input', (e) => { 
            appState.shapeFill = e.target.value; 
            updateSelectedObjectProperty('fill', e.target.value);
        });
        document.getElementById('shape-stroke').addEventListener('input', (e) => { 
            appState.shapeStroke = e.target.value; 
            updateSelectedObjectProperty('stroke', e.target.value);
        });
        document.getElementById('stroke-width').addEventListener('input', (e) => { 
            appState.strokeWidth = parseInt(e.target.value); 
            document.getElementById('stroke-width-display').textContent = appState.strokeWidth; 
            updateSelectedObjectProperty('strokeWidth', appState.strokeWidth);
        });
        document.getElementById('no-fill').addEventListener('change', (e) => { 
            appState.noFill = e.target.checked; 
            updateSelectedObjectProperty('noFill', e.target.checked);
        });
        
        document.getElementById('font-family').addEventListener('change', (e) => { 
            appState.fontFamily = e.target.value; 
            updateSelectedObjectProperty('fontFamily', e.target.value);
        });
        document.getElementById('font-size').addEventListener('input', (e) => { 
            appState.fontSize = parseInt(e.target.value); 
            document.getElementById('font-size-display').textContent = appState.fontSize; 
            updateSelectedObjectProperty('fontSize', appState.fontSize);
        });
        document.getElementById('text-color').addEventListener('input', (e) => { 
            appState.textColor = e.target.value; 
            updateSelectedObjectProperty('color', e.target.value);
        });
        document.getElementById('text-bold').addEventListener('click', (e) => { 
            e.preventDefault(); 
            appState.textBold = !appState.textBold; 
            e.target.classList.toggle('active', appState.textBold); 
            updateSelectedObjectProperty('bold', appState.textBold);
        });
        document.getElementById('text-italic').addEventListener('click', (e) => { 
            e.preventDefault(); 
            appState.textItalic = !appState.textItalic; 
            e.target.classList.toggle('active', appState.textItalic); 
            updateSelectedObjectProperty('italic', appState.textItalic);
        });
        document.getElementById('text-underline').addEventListener('click', (e) => { 
            e.preventDefault(); 
            appState.textUnderline = !appState.textUnderline; 
            e.target.classList.toggle('active', appState.textUnderline); 
            updateSelectedObjectProperty('underline', appState.textUnderline);
        });
        
        document.querySelectorAll('.align-btn').forEach(btn => {
            btn.addEventListener('click', (e) => {
                e.preventDefault();
                document.querySelectorAll('.align-btn').forEach(b => b.classList.remove('active'));
                e.target.classList.add('active');
                let alignValue = 'left';
                if (e.target.id === 'text-left') alignValue = 'left';
                if (e.target.id === 'text-center') alignValue = 'center';
                if (e.target.id === 'text-right') alignValue = 'right';
                appState.textAlign = alignValue;
                updateSelectedObjectProperty('align', alignValue);
            });
        });
        
        document.getElementById('primary-color-picker').addEventListener('input', (e) => { appState.primaryColor = e.target.value; document.getElementById('primary-color').style.backgroundColor = appState.primaryColor; });
        document.getElementById('secondary-color-picker').addEventListener('input', (e) => { appState.secondaryColor = e.target.value; document.getElementById('secondary-color').style.backgroundColor = appState.secondaryColor; });
        document.getElementById('swap-colors').addEventListener('click', () => {
            const temp = appState.primaryColor;
            appState.primaryColor = appState.secondaryColor;
            appState.secondaryColor = temp;
            document.getElementById('primary-color-picker').value = appState.primaryColor;
            document.getElementById('secondary-color-picker').value = appState.secondaryColor;
            document.getElementById('primary-color').style.backgroundColor = appState.primaryColor;
            document.getElementById('secondary-color').style.backgroundColor = appState.secondaryColor;
        });
        
        document.querySelectorAll('#quick-colors .color-btn').forEach(btn => {
            btn.addEventListener('click', function() {
                const color = this.getAttribute('data-color');
                appState.primaryColor = color;
                document.getElementById('primary-color-picker').value = color;
                document.getElementById('primary-color').style.backgroundColor = color;
                document.querySelectorAll('#quick-colors .color-btn').forEach(b => b.classList.remove('active'));
                this.classList.add('active');
            });
        });
        
        document.getElementById('show-grid').addEventListener('change', (e) => { appState.showGrid = e.target.checked; updateCanvasTransform(); });
        document.getElementById('grid-size').addEventListener('input', (e) => { appState.gridSize = parseInt(e.target.value); document.getElementById('grid-size-display').textContent = `${appState.gridSize}px`; updateCanvasTransform(); });
        document.getElementById('grid-color').addEventListener('input', (e) => { appState.gridColor = e.target.value; updateCanvasTransform(); });
        document.getElementById('show-guides').addEventListener('change', (e) => { appState.showGuides = e.target.checked; updateCanvasTransform(); });
        document.getElementById('snap-to-grid').addEventListener('change', (e) => { appState.snapToGrid = e.target.checked; });
        document.getElementById('snap-to-guides').addEventListener('change', (e) => { appState.snapToGuides = e.target.checked; });
        document.getElementById('snap-tolerance').addEventListener('input', (e) => { appState.snapTolerance = parseInt(e.target.value); document.getElementById('snap-tolerance-display').textContent = `${appState.snapTolerance}px`; });
        
        document.getElementById('zoom-in').addEventListener('click', zoomIn);
        document.getElementById('zoom-out').addEventListener('click', zoomOut);
        document.getElementById('zoom-in-btn').addEventListener('click', zoomIn);
        document.getElementById('zoom-out-btn').addEventListener('click', zoomOut);
        document.getElementById('reset-zoom').addEventListener('click', resetZoom);
        
        document.getElementById('add-layer').addEventListener('click', () => addLayer());
        document.getElementById('delete-layer').addEventListener('click', deleteCurrentLayer);
        document.getElementById('move-layer-up').addEventListener('click', moveLayerUp);
        document.getElementById('move-layer-down').addEventListener('click', moveLayerDown);
        
        document.getElementById('undo-btn').addEventListener('click', undo);
        document.getElementById('redo-btn').addEventListener('click', redo);
        document.getElementById('select-all').addEventListener('click', selectAll);
        document.getElementById('deselect-all').addEventListener('click', deselectAll);
        document.getElementById('clear-canvas').addEventListener('click', () => {
            if (confirm('Clear the canvas? This cannot be undone.')) {
                appState.layers.forEach(layer => layer.objects = []);
                appState.selectedObjects = [];
                updateLayersUI();
                updateCanvasTransform();
                saveToHistory();
                showMessage('Canvas cleared.');
            }
        });
        
        document.getElementById('clear-history').addEventListener('click', clearHistory);
        
        document.getElementById('toggle-grid').addEventListener('click', () => {
            appState.showGrid = !appState.showGrid;
            document.getElementById('show-grid').checked = appState.showGrid;
            updateCanvasTransform();
        });
        document.getElementById('toggle-guides').addEventListener('click', () => {
            appState.showGuides = !appState.showGuides;
            document.getElementById('show-guides').checked = appState.showGuides;
            updateCanvasTransform();
        });
        document.getElementById('toggle-snap').addEventListener('click', () => {
            appState.snapToGrid = !appState.snapToGrid;
            appState.snapToGuides = !appState.snapToGuides;
            document.getElementById('snap-to-grid').checked = appState.snapToGrid;
            document.getElementById('snap-to-guides').checked = appState.snapToGuides;
        });
        
        document.getElementById('new-project').addEventListener('click', newProject);
        document.getElementById('open-project').addEventListener('click', openProject);
        document.getElementById('save-project').addEventListener('click', saveProject);
        document.getElementById('save-project-as').addEventListener('click', saveProjectAs);
        document.getElementById('export-menu-btn').addEventListener('click', showExportModal);
        
        document.getElementById('canvas-settings').addEventListener('click', showCanvasSettingsModal);
        document.getElementById('apply-template').addEventListener('click', showTemplatesModal);
        
        document.getElementById('keyboard-shortcuts').addEventListener('click', showShortcutsModal);
        document.getElementById('about').addEventListener('click', showAboutModal);
        
        document.getElementById('file-input').addEventListener('change', (e) => {
            if (e.target.files.length > 0) loadProject(e.target.files[0]);
            e.target.value = '';
        });
        
        document.getElementById('confirm-text').addEventListener('click', confirmText);
        document.getElementById('cancel-text').addEventListener('click', hideTextInput);
        
        const inlineTextArea = document.getElementById('inline-text-area');
        if (inlineTextArea) {
            inlineTextArea.addEventListener('keydown', (e) => {
                if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault();
                    confirmInlineText();
                } else if (e.key === 'Escape') {
                    hideTextInput();
                }
            });
            inlineTextArea.addEventListener('blur', (e) => {
                setTimeout(() => {
                    const activeElement = document.activeElement;
                    const inlineInput = document.getElementById('inline-text-input');
                    if (isEditingInlineText && activeElement !== inlineTextArea && 
                        (!inlineInput || !inlineInput.contains(activeElement))) {
                        const text = inlineTextArea.value.trim();
                        if (text) {
                            confirmInlineText();
                        } else {
                            hideTextInput();
                        }
                    }
                }, 200);
            });
        }
        
        document.getElementById('close-export-modal').addEventListener('click', hideExportModal);
        document.getElementById('cancel-export').addEventListener('click', hideExportModal);
        document.getElementById('confirm-export').addEventListener('click', exportDrawing);
        document.getElementById('export-format').addEventListener('change', (e) => {
            document.getElementById('jpeg-quality-section').style.display = e.target.value === 'jpeg' ? 'block' : 'none';
        });
        document.querySelectorAll('input[name="export-size"]').forEach(radio => {
            radio.addEventListener('change', (e) => {
                document.getElementById('custom-size-section').style.display = e.target.value === 'custom' ? 'block' : 'none';
            });
        });
        
        document.getElementById('close-canvas-settings-modal').addEventListener('click', hideCanvasSettingsModal);
        document.getElementById('cancel-canvas-settings').addEventListener('click', hideCanvasSettingsModal);
        document.getElementById('apply-canvas-settings').addEventListener('click', applyCanvasSettings);
        document.querySelectorAll('.preset-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                document.getElementById('canvas-width').value = btn.dataset.width;
                document.getElementById('canvas-height').value = btn.dataset.height;
            });
        });
        
        document.getElementById('close-templates-modal').addEventListener('click', hideTemplatesModal);
        document.getElementById('cancel-template').addEventListener('click', hideTemplatesModal);
        document.getElementById('apply-template-btn').addEventListener('click', applyTemplate);
        
        document.getElementById('close-shortcuts-modal').addEventListener('click', hideShortcutsModal);
        document.getElementById('close-about-modal').addEventListener('click', hideAboutModal);
        
        document.querySelectorAll('.modal').forEach(modal => {
            modal.addEventListener('click', (e) => {
                if (e.target === modal) modal.classList.remove('active');
            });
        });
        
        document.addEventListener('keydown', handleKeyboardShortcuts);
        window.addEventListener('resize', resizeCanvas);
    }

    function init() {
        initLayers();
        initTemplates();
        setupEventListeners();
        resizeCanvas();
        setTool('select');
        saveToHistory();
        setTimeout(() => showMessage('Welcome to Sketch Pad! Start drawing...'), 500);
    }

    init();
});