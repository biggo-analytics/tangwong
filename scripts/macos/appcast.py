"""Generate the single full update. The caller signs this feed after stapling and signing the DMG."""
import plistlib
import sys
from pathlib import Path
from xml.etree import ElementTree as ET

info = plistlib.loads(Path(sys.argv[1]).read_bytes())
dmg = Path(sys.argv[2])
version = info["CFBundleShortVersionString"]
url = f"https://github.com/biggo-analytics/tangwong/releases/download/mac-v{version}/TangWong.dmg"
rss = ET.Element("rss", version="2.0", attrib={"xmlns:sparkle": "http://www.andymatuschak.org/xml-namespaces/sparkle"})
channel = ET.SubElement(rss, "channel")
ET.SubElement(channel, "title").text = "TangWong for Mac"
item = ET.SubElement(channel, "item")
ET.SubElement(item, "title").text = "TangWong " + version
ET.SubElement(item, "sparkle:version").text = info["CFBundleVersion"]
ET.SubElement(item, "sparkle:shortVersionString").text = version
ET.SubElement(item, "sparkle:minimumSystemVersion").text = info["LSMinimumSystemVersion"]
ET.SubElement(item, "enclosure", {"url": url, "length": str(dmg.stat().st_size),
                                  "type": "application/octet-stream", "sparkle:edSignature": sys.argv[3]})
ET.ElementTree(rss).write(sys.argv[4], encoding="utf-8", xml_declaration=True)
