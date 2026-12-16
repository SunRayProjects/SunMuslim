var SHELL_CACHE='sunproject-shell-v3';
var ASSET_CACHE='sunproject-assets-v3';
var QURAN_CACHE='sunproject-quran-v3';
var APP_SHELL=['/','/index.html','/sunmuslim/','/sunmuslim/index.html'];
var STATIC_HOSTS=['fonts.googleapis.com','fonts.gstatic.com','cdnjs.cloudflare.com'];
var OFFLINE_ASSETS=[
  'https://fonts.googleapis.com/css2?family=Amiri:wght@400;700&family=IBM+Plex+Sans:wght@400;500;600&family=Playfair+Display:wght@600;700&display=swap',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css',
  'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.min.js'
];

self.addEventListener('install',function(event){
  event.waitUntil(caches.open(SHELL_CACHE).then(function(cache){
    return Promise.all(APP_SHELL.map(function(path){
      var request=new Request(new URL(path,self.location.origin),{cache:'reload'});
      return fetch(request).then(function(response){if(!response.ok)throw new Error('Could not cache '+path);return cache.put(request,response)})
    }))
  }).then(function(){
    return Promise.all(OFFLINE_ASSETS.map(cacheOptionalAsset))
  }).then(function(){
    return self.skipWaiting()
  }))
});

self.addEventListener('activate',function(event){
  event.waitUntil(caches.keys().then(function(keys){
    return Promise.all(keys.filter(function(key){return key.indexOf('sunproject-')===0&&[SHELL_CACHE,ASSET_CACHE,QURAN_CACHE].indexOf(key)<0})
      .map(function(key){return caches.delete(key)}))
  }).then(function(){return self.clients.claim()}))
});

function cacheResponse(cacheName,request,response){
  if(response.ok||response.type==='opaque'){
    return caches.open(cacheName).then(function(cache){return cache.put(request,response.clone())}).then(function(){return response})
  }
  return response
}

function networkFirst(request,fallback){
  return fetch(request,{cache:'reload'}).then(function(response){
    if(response.ok)return cacheResponse(SHELL_CACHE,request,response);
    if(response.status===304)return caches.match(request).then(function(cached){return cached||response});
    return response
  }).catch(function(){
    return caches.match(request).then(function(cached){
      if(cached)return cached;
      return caches.match(fallback).then(function(shell){if(shell)return shell;throw new Error('Offline page is not cached')})
    })
  })
}

function cacheFirst(request){
  return caches.match(request).then(function(cached){
    if(cached)return cached;
    return fetch(request).then(function(response){return cacheResponse(ASSET_CACHE,request,response)})
  })
}

function cacheOptionalAsset(url){
  var controller=new AbortController(),request=new Request(url,{mode:'cors',signal:controller.signal});
  var timeout=setTimeout(function(){controller.abort()},10000);
  return fetch(request).then(function(response){
    if(response.ok)return caches.open(ASSET_CACHE).then(function(cache){return cache.put(request,response)})
  }).catch(function(){}).then(function(){clearTimeout(timeout)})
}

function cacheQuranApi(request){
  return fetch(request).then(function(response){
    return cacheResponse(QURAN_CACHE,request,response).then(function(result){
      return caches.open(QURAN_CACHE).then(function(cache){return cache.keys()}).then(function(keys){
        if(keys.length<=24)return result;
        return caches.open(QURAN_CACHE).then(function(cache){
          return Promise.all(keys.slice(0,keys.length-24).map(function(key){return cache.delete(key)})).then(function(){return result})
        })
      })
    })
  }).catch(function(){return caches.match(request).then(function(cached){if(cached)return cached;throw new Error('Quran data is not cached')})})
}

self.addEventListener('fetch',function(event){
  var request=event.request;
  if(request.method!=='GET')return;
  var url=new URL(request.url);
  if(url.origin===self.location.origin){
    if(request.mode==='navigate'){
      var path=url.pathname;
      if(path.charAt(path.length-1)==='/')path+='index.html';
      event.respondWith(networkFirst(request,new URL(path,self.location.origin).href))
    }
    return
  }
  if(STATIC_HOSTS.indexOf(url.hostname)>-1){event.respondWith(cacheFirst(request));return}
  if(url.hostname==='api.alquran.cloud'&&/^\/v1\/surah(?:\/|$)/.test(url.pathname)){
    event.respondWith(cacheQuranApi(request))
  }
});
