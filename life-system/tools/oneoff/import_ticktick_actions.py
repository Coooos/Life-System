import csv, json, urllib.request
from datetime import datetime, timezone, timedelta
from pathlib import Path

BASE = 'http://127.0.0.1:8848'
SRC = Path(r'D:\桌面\.csv')
records = list(csv.reader(SRC.open(encoding='utf-8-sig', newline='')))
header_i = next(i for i, row in enumerate(records) if 'Title' in row and 'Status' in row)
header = records[header_i]
rows = [dict(zip(header, row)) for row in records[header_i + 1:] if len(row) == len(header)]

def local_date(value):
    if not value:
        return ''
    try:
        dt = datetime.strptime(value, '%Y-%m-%dT%H:%M:%S%z').astimezone(timezone(timedelta(hours=8)))
        return dt.date().isoformat()
    except ValueError:
        return ''

def api(path, method='GET', body=None):
    data = None if body is None else json.dumps(body, ensure_ascii=False).encode('utf-8')
    req = urllib.request.Request(BASE + path, data=data, method=method, headers={'Content-Type':'application/json'})
    with urllib.request.urlopen(req, timeout=8) as res:
        return json.loads(res.read().decode('utf-8'))

existing = api('/api/db/actions').get('value') or []
existing_ids = {str(x.get('id')) for x in existing}
existing_titles = {str(x.get('title','')).strip() for x in existing}
imports = []
for r in rows:
    if r.get('List Name') != 'Inbox' or r.get('Status') != '0' or r.get('Repeat','').strip():
        continue
    title = r.get('Title','').strip()
    if not title or title in existing_titles:
        continue
    task_id = r.get('taskId','').strip()
    action_id = 'ticktick-' + task_id if task_id else 'ticktick-' + str(abs(hash(title)))
    if action_id in existing_ids:
        continue
    imports.append({
        'id': action_id,
        'title': title,
        'status': 'inbox',
        'dueDate': local_date(r.get('Due Date','')),
        'source': 'manual',
        'sourceId': task_id,
        'createdAt': local_date(r.get('Created Time','')) or datetime.now().date().isoformat(),
        'completedAt': '',
        'sortOrder': len(existing) + len(imports),
        'note': 'TickTick 导入 · Inbox'
    })
if imports:
    api('/api/db/actions', 'POST', {'value': existing + imports})
print(json.dumps({'imported': len(imports), 'titles': [x['title'] for x in imports]}, ensure_ascii=False, indent=2))
