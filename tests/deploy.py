import os, urllib.request
url = os.environ['HOMEFRAG_URL']
with urllib.request.urlopen(url + '/version') as response:
    assert response.headers['Cache-Control'] == 'no-store'
    assert response.read().decode().strip() == os.getenv('HOMEFRAG_COMMIT', 'local')
