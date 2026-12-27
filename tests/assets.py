import os, urllib.request, gzip
base = os.environ['HOMEFRAG_URL']
total = 0
for path, kind in [('vision/vision_wasm_module_internal.wasm','application/wasm'),
                   ('vision/vision_wasm_module_internal.js','text/javascript'),
                   ('vision/pose.task','application/octet-stream'),('xr/xr.js','text/javascript')]:
    url = base + '/v1/' + path
    raw = urllib.request.urlopen(url).read()
    for encoding in ['br','gzip']:
        with urllib.request.urlopen(urllib.request.Request(url,headers={'Accept-Encoding':encoding})) as response:
            assert response.headers['Content-Encoding']==encoding
            assert response.headers['Content-Type']==kind
            assert response.headers['Vary']=='Accept-Encoding'
            assert '31536000, immutable' in response.headers['Cache-Control']
            body=response.read()
            if encoding=='gzip': assert gzip.decompress(body)==raw
            elif path.startswith('vision/'): total+=len(body)
print('Brotli detection bytes',total)
assert total < 9000000
