#if UNITY_EDITOR
using UnityEditor;
using UnityEngine;
using System.IO;
using System.Net;
using System.Security.Cryptography;
public static class AssetSources {
 [MenuItem("Reality Error/Download CC0 character and furniture packs")]
 public static void Download(){string folder=Path.GetFullPath("RealityAssetDownloads");Directory.CreateDirectory(folder);Get(folder,"Universal-Base-Characters-Standard.zip","fdbf1804c90dfc1ea03e992bff7da2dfd1a79318e13270a660180f9308455f40");Get(folder,"kenney_furniture-kit.zip","e67652d0932cee41683f74711c03d3e192a2af9979ef8e6b237711f5482d46b0");Debug.Log("Verified archives in "+folder+"; extract FBX files into Assets and configure character prefabs.");}
 static void Get(string folder,string name,string expected){var path=Path.Combine(folder,name);using(var client=new WebClient())client.DownloadFile("https://github.com/WaviestSun/atelier-packs/releases/download/packs-2/"+name,path);using(var file=File.OpenRead(path))using(var sha=SHA256.Create()){string actual=System.BitConverter.ToString(sha.ComputeHash(file)).Replace("-","").ToLowerInvariant();if(actual!=expected)throw new System.Exception("Asset checksum mismatch: "+name);}}
}
#endif