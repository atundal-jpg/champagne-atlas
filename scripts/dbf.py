import sys, shapefile, collections
r = shapefile.Reader(sys.argv[1], encoding=open(sys.argv[1]+'.cpg').read().strip() or 'utf-8')
print(r.shapeType, len(r), r.fields[1:])
print(open(sys.argv[1]+'.prj').read())
for i in range(3): print(r.record(i).as_dict())
recs=[x.as_dict() for x in r.iterRecords()]
import json; json.dump(recs, open(sys.argv[2],'w'))
c=collections.Counter(x['app'] for x in recs)
print('apps:',len(c))
for k,v in sorted(c.items()):
    if any(s in k.lower() for s in ['champ','riceys','coteaux']): print(repr(k),v)
