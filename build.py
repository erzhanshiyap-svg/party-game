#!/usr/bin/env python3
"""Собирает src/ в один самодостаточный index.html. Запуск: python3 build.py"""
import base64, json, pathlib, re
src = pathlib.Path(__file__).parent / 'src'
read = lambda n: (src / n).read_text(encoding='utf-8')
html = read('index.html')
castle = 'data:image/svg+xml;base64,' + base64.b64encode(read('castle.svg').encode()).decode()
html = re.sub(r'<link rel="stylesheet" href="style\.css">', lambda m: '<style>\n' + read('style.css').replace('castle.svg', castle) + '</style>', html)
html = re.sub(r'<script src="([^"]+)"></script>', lambda m: '<script>\n' + re.sub(r'</(script)', r'<\\/\1', read(m[1])) + '\n</script>', html)
root = src.parent
(root / 'index.html').write_text(html, encoding='utf-8')
version = int(re.search(r'const VERSION = (\d+)', read('content.js'))[1])
(root / 'version.json').write_text(json.dumps({'v': version}) + '\n')
print('index.html', len(html) // 1024, 'КБ, версия', version)
