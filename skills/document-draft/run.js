async function run(input){
 const template=input?.template
 if(typeof template!=='string'||template.length>50000)throw Error('Invalid template')
 const fields=new Set(),missing=new Set(),marker=/\{\{([^{}\r\n]*)\}\}/gu
 if(/[{}]{2}/.test(template.replace(marker,''))||/\{\{\{|\}\}\}/.test(template))throw Error('Check braces')
 const values=input.values??{}
 if(typeof values!=='object'||Array.isArray(values))throw Error('Invalid values')
 let size=template.length
 const text=template.replace(marker,(token,raw)=>{
  const key=raw.trim()
  if(!key||key.length>80||fields.add(key).size>100)throw Error('Invalid field')
  const value=Object.hasOwn(values,key)?values[key]:''
  if(typeof value!=='string'||value.length>1000)throw Error('Invalid value')
  if(!value.trim()){missing.add(key);return token}
  size+=value.length-token.length
  if(size>90000)throw Error('Draft too large')
  return value
 })
 if(!fields.size)throw Error('No fields')
 return text+'\n\nMissing: '+([...missing].join(', ')||'none')
}
