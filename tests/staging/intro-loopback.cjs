// Loopback only. Stream multipart bodies intact instead of Playwright request interception.
const http=require('node:http');
http.createServer((req,res)=>{
 const edge=req.url==='/functions/v1/teacher-intro';
 const relay=http.request({hostname:'127.0.0.1',port:edge?8249:8246,path:req.url,method:req.method,headers:req.headers},out=>{
  res.writeHead(out.statusCode,out.headers);
  out.pipe(res);
 });
 relay.on('error',()=>{res.writeHead(502);res.end()});
 req.pipe(relay);
}).listen(8251,'127.0.0.1');
