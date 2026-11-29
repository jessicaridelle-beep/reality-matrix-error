using UnityEngine;
using UnityEngine.AI;
using System;
using System.Collections.Generic;

public class RealityWorld : MonoBehaviour {
 [Serializable] public class AssetEntry { public string name; public string[] aliases; public GameObject prefab; }
 public AssetEntry[] catalog;
 public Transform spawnPoint;
 public Light sun;
 public float hours=8, timeSpeed=1;
 public string prompt="", status="Ready";
 readonly List<GameObject> spawned=new List<GameObject>();
 void Update(){ hours=(hours+Time.deltaTime*timeSpeed/60)%24; if(sun) sun.transform.rotation=Quaternion.Euler(hours*15-90,170,0); }
 void OnGUI(){ GUILayout.BeginArea(new Rect(15,15,Mathf.Min(Screen.width-30,480),180),GUI.skin.box); GUILayout.Label("REALITY ERROR | "+hours.ToString("F2")); prompt=GUILayout.TextField(prompt); if(GUILayout.Button("Execute")) Execute(prompt); GUILayout.Label(status); GUILayout.EndArea(); }
 static int Distance(string a,string b){int[] d=new int[b.Length+1];for(int j=0;j<=b.Length;j++)d[j]=j;for(int i=1;i<=a.Length;i++){int p=d[0];d[0]=i;for(int j=1;j<=b.Length;j++){int v=d[j];d[j]=Math.Min(Math.Min(d[j]+1,d[j-1]+1),p+(a[i-1]==b[j-1]?0:1));p=v;}}return d[b.Length];}
 public void Execute(string raw){string s=raw.ToLowerInvariant().Trim(); if(s=="reset"){foreach(var o in spawned)if(o)Destroy(o);spawned.Clear();status="Reset";return;} if(s=="night"){hours=23;return;}if(s=="day"){hours=12;return;} if(s.StartsWith("time speed ")&&float.TryParse(s.Substring(11),out float speed)){timeSpeed=Mathf.Clamp(speed,0,100);return;}
 AssetEntry best=null;int score=99;bool tie=false;foreach(var e in catalog??new AssetEntry[0]){if(e==null||!e.prefab)continue;var names=new List<string>{e.name};if(e.aliases!=null)names.AddRange(e.aliases);foreach(var word in s.Split(' '))foreach(var alias in names){if(string.IsNullOrEmpty(alias))continue;int n=Distance(word,alias.ToLowerInvariant());if(n<score){score=n;best=e;tie=false;}else if(n==score&&best!=e)tie=true;}}
 if(best==null||score>2||tie){status="No unambiguous registered asset. No object spawned.";return;}Transform t=spawnPoint?spawnPoint:transform;var obj=Instantiate(best.prefab,t.position+t.forward*5,Quaternion.identity);spawned.Add(obj);status="Verified: "+best.name;}
}
