"""Shared screenshot preparation, inference instructions, limits and validators."""
from itertools import groupby
import json
import re
from PIL import Image, ImageDraw, ImageFont


def form_grid(image):
    """Match long, flat top and bottom edges in the demo form crop.
    No text, selector or field order is used to infer a control's identity.
    """
    with Image.open(image) as frame:
        mono = frame.convert('L')
    pixels = mono.tobytes()
    edges = {}
    for y in range(mono.height):
        x = 0
        for color, group in groupby(pixels[y*mono.width:(y+1)*mono.width]):
            width = len(bytes(group))
            if color < 253 and width >= mono.width * .12:
                edges.setdefault((x, width), []).append(y)
            x += width
    centers = {}
    for (x, width), lines in edges.items():
        for top, bottom in zip(lines, lines[1:]):
            if 25 <= bottom-top <= 65 and all(
                    any(mono.getpixel((col,y)) < 253 for col in range(max(0,x-8),x+1))
                    for y in range(top+5,bottom-4,4)):
                centers.setdefault((top+bottom)//2, set()).add(x+width//2)
    if len(centers) != 5 or any(len(xs) != 2 for xs in centers.values()):
        return None
    return [[[round(x*1000/mono.width),round(y*1000/mono.height)]
             for x in sorted(centers[y])] for y in sorted(centers)]


def prepare(image, task, mode, new=True):
    with Image.open(image) as frame:
        w,h = frame.size
    instruction = ('Locate the UI element described below. Return only a JSON object with x and y integer coordinates normalized to 0-1000.\n' if new else
                   'Find a GUI element and return only Click(x, y), in absolute pixel coordinates from the top left of the screenshot.\n')
    navigate = new and mode
    source=image
    if navigate in ('zoom','zoom3'):
        factor = 2 if navigate == 'zoom' else 3
        with Image.open(source) as frame:
            source=frame.convert('RGB').resize((factor*w,factor*h),Image.Resampling.LANCZOS)
        navigate=False
    if navigate == 'grid':
        grid = form_grid(image)
        if grid:
            with Image.open(image) as frame:
                source = frame.convert('RGB')
            draw = ImageDraw.Draw(source)
            font = ImageFont.load_default(size=20)
            for i,(cx,cy) in enumerate(point for row in grid for point in row):
                x,y = round(cx*w/1000)-30, round(cy*h/1000)
                draw.rectangle((x-14,y-14,x+14,y+14),fill='navy')
                draw.text((x,y),chr(65+i),fill='white',font=font,anchor='mm')
        return source, task, 150, (navigate,w,h,new,grid)
    if navigate in ('date','month','fields','positions','plan','single'):
        instruction = ''
    elif navigate == 'read':
        instruction = 'Transcribe the time buttons in order. Only return the visible times separated by commas, like 1:00 PM, 1:15 PM. No JSON.'
    elif navigate == 'direction':
        instruction = ''
    elif navigate:
        instruction = ('Choose one action based only on the screenshot. If the requested time is below the visible list, scroll down over the center of the list. Otherwise click the correct time. Return only JSON {"action":"scroll" or "click","x":integer,"y":integer} with normalized coordinates 0 to 999. ')
    limit={'date':16,'month':5,'fields':125,'positions':150,'plan':384,'single':96,'direction':6,'read':60}.get(navigate,48)
    return source, instruction+task, limit, (navigate,w,h,new)


def decode(answer_text, navigate, w, h, new, grid=None):
    if navigate == 'grid':
        try:
            cells = json.loads(answer_text)
            if not grid or not isinstance(cells, dict):
                return dict(value=None)
            points = {}
            aliases = {'firstname':'first', 'lastname':'last', 'phonenumber':'phone'}
            for key, cell in cells.items():
                key = re.sub('[^a-z]', '', key.lower())
                key = aliases.get(key,key)
                if key not in ('first','last','email','phone','notes','next') or key in points:
                    return dict(value=None)
                if isinstance(cell,str) and re.fullmatch('[A-J]',cell):
                    row,col = divmod(ord(cell)-65,2)
                    points[key] = grid[row][col]
            return dict(value=points or None)
        except ValueError:
            return dict(value=None)
    if navigate in ('date','month','fields','positions','plan','single'):
        answer = answer_text.strip()
        value = None
        if navigate == 'single':
            fenced = re.fullmatch(r'`{3}(?:json)?\s*(.*?)\s*`{3}',answer,re.S|re.I)
            if fenced: answer = fenced.group(1)
        if navigate == 'date':
            found = re.fullmatch(r'\d{4}-\d{2}-\d{2}',answer)
            if found: value = found.group()
        elif navigate == 'month':
            if answer.upper() in ('CURRENT','NEXT','PREVIOUS'): value=answer.upper()
        else:
            try:
                obj=json.loads(answer)
                if isinstance(obj,dict): value=obj
            except ValueError: pass
        return dict(value=value)
    if navigate == 'read':
        labels = re.findall(r'\b(?:1[0-2]|0?[1-9]):[0-5][0-9] [AP]M\b',answer_text.upper())
        return dict(labels=labels)
    if navigate == 'direction':
        direction={'EARLIER':'UP','LATER':'DOWN','VISIBLE':'CLICK','GAP':'NONE'}.get(answer_text.strip().upper().rstrip('.'),'INVALID')
        return dict(action=direction)
    action = 'click'
    point = None
    if new:
        try:
            obj=json.loads(answer_text.strip())
            if navigate:
                action=obj['action']
                if action not in ('click','scroll'): raise ValueError()
            if all(type(obj[k]) is int and 0<=obj[k]<1000 for k in ('x','y')):
                point=[round(obj['x']*w/1000),round(obj['y']*h/1000)]
        except (ValueError,TypeError,KeyError): pass
    else:
        match=re.fullmatch(r'\s*click\(\s*(\d+)\s*,\s*(\d+)\s*\)\s*',answer_text,re.I)
        if match: point=list(map(int,match.groups()))
    return dict(point=point,action=action if point else 'invalid')
