import os
import requests
import xml.etree.ElementTree as ET
from bs4 import BeautifulSoup
from flask import Flask, jsonify, render_template, request
from datetime import datetime

app = Flask(__name__)

FEED_URL = "https://docs.cloud.google.com/feeds/bigquery-release-notes.xml"

def parse_iso_date(date_str):
    """
    Parses date string (e.g., '2026-06-29T00:00:00-07:00') and returns a formatted date
    and an ISO string for sorting.
    """
    try:
        # The updated string is in ISO 8601 format
        # E.g. '2026-06-29T00:00:00-07:00'
        # Let's parse it using datetime.fromisoformat
        dt = datetime.fromisoformat(date_str)
        return dt.strftime("%Y-%m-%d"), dt.strftime("%b %d, %Y")
    except Exception:
        return "", date_str

def parse_feed_content(content_html):
    """
    Parses the CDATA HTML content of a feed entry and splits it into individual updates.
    Returns a list of updates, where each update is a dict with category, content_html, and content_text.
    """
    if not content_html:
        return []
    
    soup = BeautifulSoup(content_html, 'html.parser')
    updates = []
    current_update = None

    for child in soup.contents:
        if isinstance(child, str):
            text = child.strip()
            if not text:
                continue
            if current_update is None:
                current_update = {
                    'category': 'General',
                    'content_html': '',
                    'content_text': ''
                }
            current_update['content_html'] += text
            current_update['content_text'] += text + '\n'
        elif child.name in ['h1', 'h2', 'h3', 'h4', 'h5', 'h6']:
            if current_update:
                updates.append(current_update)
            current_update = {
                'category': child.get_text().strip(),
                'content_html': '',
                'content_text': ''
            }
        else:
            if current_update is None:
                current_update = {
                    'category': 'General',
                    'content_html': '',
                    'content_text': ''
                }
            # Add target="_blank" and rel="noopener noreferrer" to links
            if child.name == 'a':
                child['target'] = '_blank'
                child['rel'] = 'noopener noreferrer'
            else:
                for a in child.find_all('a'):
                    a['target'] = '_blank'
                    a['rel'] = 'noopener noreferrer'
                    
            current_update['content_html'] += str(child)
            current_update['content_text'] += child.get_text() + '\n'

    if current_update:
        updates.append(current_update)
        
    # Clean up whitespace and format text for each update
    for u in updates:
        # Clean extra newlines
        u['content_text'] = '\n'.join([line.strip() for line in u['content_text'].split('\n') if line.strip()])
        # Standardize category labels (e.g. 'Change' -> 'Changed', 'Feature' -> 'Feature')
        cat = u['category'].lower()
        if 'feature' in cat:
            u['category'] = 'Feature'
        elif 'change' in cat:
            u['category'] = 'Change'
        elif 'deprecat' in cat:
            u['category'] = 'Deprecated'
        elif 'fix' in cat:
            u['category'] = 'Fixed'
        else:
            u['category'] = u['category'].capitalize()
            
    return updates

@app.route('/')
def index():
    return render_template('index.html')

@app.route('/api/releases')
def get_releases():
    try:
        # Fetch the RSS feed
        headers = {
            'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'
        }
        response = requests.get(FEED_URL, headers=headers, timeout=15)
        response.raise_for_status()
        
        # Parse XML
        root = ET.fromstring(response.content)
        
        # Namespace
        ns = {'atom': 'http://www.w3.org/2005/Atom'}
        
        feed_title = root.find('atom:title', ns)
        feed_title = feed_title.text if feed_title is not None else "BigQuery Release Notes"
        
        parsed_entries = []
        entry_idx = 0
        
        for entry in root.findall('atom:entry', ns):
            title = entry.find('atom:title', ns)
            entry_title = title.text if title is not None else ""
            
            updated_elem = entry.find('atom:updated', ns)
            updated_str = updated_elem.text if updated_elem is not None else ""
            
            link_elem = entry.find('atom:link', ns)
            link_href = link_elem.attrib.get('href', '') if link_elem is not None else ''
            
            id_elem = entry.find('atom:id', ns)
            entry_id = id_elem.text if id_elem is not None else str(entry_idx)
            
            content_elem = entry.find('atom:content', ns)
            content_html = content_elem.text if content_elem is not None else ''
            
            iso_date, formatted_date = parse_iso_date(updated_str)
            if not formatted_date and entry_title:
                formatted_date = entry_title
                
            updates = parse_feed_content(content_html)
            
            for sub_idx, update in enumerate(updates):
                parsed_entries.append({
                    'id': f"{entry_id}_{sub_idx}",
                    'date_raw': updated_str,
                    'iso_date': iso_date or updated_str[:10],
                    'date_formatted': formatted_date,
                    'link': link_href,
                    'category': update['category'],
                    'content_html': update['content_html'],
                    'content_text': update['content_text']
                })
                
            entry_idx += 1
            
        return jsonify({
            'success': True,
            'title': feed_title,
            'last_fetched': datetime.now().strftime("%Y-%m-%d %H:%M:%S"),
            'count': len(parsed_entries),
            'releases': parsed_entries
        })
        
    except Exception as e:
        app.logger.error(f"Error fetching/parsing feed: {str(e)}")
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500

if __name__ == '__main__':
    # Default to port 8080 or custom port
    port = int(os.environ.get('PORT', 8080))
    app.run(host='0.0.0.0', port=port, debug=True)
