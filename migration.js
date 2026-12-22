(function(root){
function migrate(raw,storage,validate,key){
 if(raw===null||raw===undefined)return 'empty';
 if(storage.getItem(key)!==null)return 'existing';
 if(typeof raw!=='string'||raw.length>8000000)throw Error('旧数据格式异常');
 const data=JSON.parse(raw);validate(data);
 storage.setItem(key,raw);return 'restored';
}
root.TRCNMigrationCore={migrate};if(typeof module==='object')module.exports=root.TRCNMigrationCore;
})(globalThis);
